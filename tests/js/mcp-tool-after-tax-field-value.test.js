'use strict';

const { server, toolNamed } = require('./mcp-tools/_helpers');

const name = 'after_tax_field_value';
const call = args => server().call(name, args);

// Invented five-year field, every number a user input (no figures of ours).
const FIELD = {
  production_mmbbl: [0, 2, 1.5, 1, 0.5],
  price_usd_per_bbl: [70, 70, 70, 70, 70],
  opex_usd_million: [0, 20, 18, 16, 14],
  capex_usd_million: [150, 0, 0, 0, 0],
  abandonment_usd_million: [0, 0, 0, 0, 10],
  tax_rate_percent: 21,
  expensed_fraction: 0.85,
  amortisation_years: 5,
  discount_rate_percent: 10,
};

test('after-tax cash flow, NPV and rate of return match the hand calculation', () => {
  // Deductions: 0.85 x 150 = 127.5 at once, 22.5 / 5 = 4.5 a year from year 0.
  // Taxable: -132, 115.5, 82.5, 49.5, 6.5; tax 21 % of each, negative in year 0 (loss used at once).
  const { result: r, warnings } = call(FIELD).structuredContent;
  const close = (got, want) => got.forEach((v, i) => expect(v).toBeCloseTo(want[i], 9));
  close(r.revenue_usd_million, [0, 140, 105, 70, 35]);
  close(r.tax_deductions_usd_million, [132, 4.5, 4.5, 4.5, 4.5]);
  close(r.tax_usd_million, [-27.72, 24.255, 17.325, 10.395, 1.365]);
  const net = [-122.28, 95.745, 69.675, 43.605, 9.635];
  close(r.net_cash_flow_usd_million, net);
  // Mid-year discounting: flow i at i + 0.5 years.
  const npv = net.reduce((s, c, i) => s + c / 1.1 ** (i + 0.5), 0);
  expect(r.npv_usd_million).toBeCloseTo(npv, 9);
  expect(r.npv_usd_million).toBeCloseTo(58.814788, 5);
  expect(r.irr_percent).toBeCloseTo(40.040386, 5);
  expect(r.economic_life_years).toBe(5);
  expect(warnings.join(' ')).toMatch(/losses lower tax in the year they arise/i);
});

test('at a tax rate of zero the value agrees with cash_flow_value', () => {
  const pre = call({ ...FIELD, tax_rate_percent: 0 }).structuredContent.result;
  const flows = pre.net_cash_flow_usd_million;
  const cfv = server().call('cash_flow_value', { cash_flows: flows, discount_rate_percent: 10, period: 'annual' })
    .structuredContent.result;
  // cash_flow_value puts the first flow at time 0; this tool puts it at mid-year, half a year later.
  expect(pre.npv_usd_million).toBeCloseTo(cfv.npv / 1.1 ** 0.5, 9);
  expect(pre.irr_percent / 100).toBeCloseTo(cfv.irr_per_period, 9);
  flows.forEach((v, i) => expect(v).toBeCloseTo(
    FIELD.production_mmbbl[i] * 70 - FIELD.opex_usd_million[i] - FIELD.capex_usd_million[i] - FIELD.abandonment_usd_million[i], 12));
});

test('a first year later than the valuation date discounts every flow further', () => {
  const now = call(FIELD).structuredContent.result.npv_usd_million;
  const later = call({ ...FIELD, first_year_offset_years: 3 }).structuredContent.result.npv_usd_million;
  expect(later).toBeCloseTo(now / 1.1 ** 3, 9);
});

test('a no-root warning is limited to the range searched by the field tool', () => {
  const { result: r, warnings } = call({ ...FIELD, capex_usd_million: [0, 0, 0, 0, 0] }).structuredContent;
  expect(r.irr_percent).toBeNull();
  const text = warnings.join(' ');
  expect(text).toMatch(/no zero between 0 % and 500 %/);
  expect(text).not.toMatch(/does not change sign/);
});

test('economic life ends at the last year with revenue above opex', () => {
  const r = call({ ...FIELD, opex_usd_million: [0, 20, 18, 80, 50] }).structuredContent.result;
  expect(r.economic_life_years).toBe(3);
});

test('refuses series of different lengths and an impossible tax rate', () => {
  expect(call({ ...FIELD, opex_usd_million: [0, 20] }).isError).toBe(true);
  expect(call({ ...FIELD, tax_rate_percent: 120 }).isError).toBe(true);
  expect(call({ ...FIELD, expensed_fraction: 1.5 }).isError).toBe(true);
});

test('equal NPV signs at 0 % and 500 % are not taken as proof that no rate exists (review of #872)', () => {
  // Zero tax, net flows -100, 230, -132: NPV -2.000 at 0 % and -26.672 at 500 %, yet zero at 10 % and 20 %.
  const { result: r, warnings } = call({
    production_mmbbl: [0, 1, 0], price_usd_per_bbl: [0, 230, 0],
    opex_usd_million: [0, 0, 0], capex_usd_million: [100, 0, 0], abandonment_usd_million: [0, 0, 132],
    tax_rate_percent: 0, expensed_fraction: 1, amortisation_years: 1, discount_rate_percent: 10,
  }).structuredContent;
  r.net_cash_flow_usd_million.forEach((v, i) => expect(v).toBeCloseTo([-100, 230, -132][i], 12));
  expect(Math.abs(r.npv_usd_million)).toBeLessThan(1e-9);
  expect(r.irr_percent).toBeNull();
  const text = warnings.join(' ');
  expect(text).toMatch(/zero at 2 rates between 0 % and 500 % a year \(10, 20 %\)/);
  expect(text).not.toMatch(/keeps its sign/);
  // At 15 % the NPV is +0.176277 between the two roots; the report names neither bracketing nor "no rate".
  const at15 = call({
    production_mmbbl: [0, 2.5, 0], price_usd_per_bbl: [100, 100, 100],
    opex_usd_million: [0, 20, 0], capex_usd_million: [100, 0, 0], abandonment_usd_million: [0, 0, 132],
    tax_rate_percent: 0, expensed_fraction: 1, amortisation_years: 1, discount_rate_percent: 15,
  }).structuredContent;
  expect(at15.result.npv_usd_million).toBeCloseTo(0.176277, 6);
  expect(at15.warnings.join(' ')).toMatch(/\(10, 20 %\)/);
  const { answer } = require('../../scripts/mcp/report-tools/after_tax_field_value.js');
  const said = answer({ discount_rate_percent: 15 }, at15.result, v => String(Number(v.toPrecision(6))));
  expect(said).toMatch(/no single rate of return is given .*see the warnings/);
  expect(said).not.toMatch(/bracketed|none or several/);
});

test('three rates on 0 % to 500 % give no rate of return, not one of them (review of #872, round 3)', () => {
  // Zero tax, net -10, 87, -230, 168. With x = 1 / (1 + r): -10 + 87x - 230x^2 + 168x^3 = 0 at r = 0.2, 2.5 and 3,
  // since 168(x - 1/1.2)(x - 1/3.5)(x - 1/4) expands to the same cubic (168 / (1.2 x 3.5 x 4) = 10).
  const args = {
    production_mmbbl: [0, 1, 0, 2], price_usd_per_bbl: [100, 100, 100, 100],
    opex_usd_million: [0, 13, 0, 22], capex_usd_million: [10, 0, 230, 0], abandonment_usd_million: [0, 0, 0, 10],
    tax_rate_percent: 0, expensed_fraction: 1, amortisation_years: 1, discount_rate_percent: 10,
  };
  const { result: r, warnings } = call(args).structuredContent;
  r.net_cash_flow_usd_million.forEach((v, i) => expect(v).toBeCloseTo([-10, 87, -230, 168][i], 12));
  expect(r.irr_percent).toBeNull();
  const text = warnings.join(' ');
  expect(text).toMatch(/zero at 3 rates between 0 % and 500 % a year \(20, 250, 300 %\)/);
  // cash_flow_value gives no rate for the same flows either.
  const cfv = server().call('cash_flow_value', { cash_flows: r.net_cash_flow_usd_million, discount_rate_percent: 10, period: 'annual' })
    .structuredContent.result;
  expect(cfv.irr_per_period).toBeNull();
});

test('at a tax rate of zero and an offset the NPV is cash_flow_value over (1 + r)^(offset + 0.5) (review of #872, round 3)', () => {
  const pre = call({ ...FIELD, tax_rate_percent: 0, first_year_offset_years: 2 }).structuredContent.result;
  const cfv = server().call('cash_flow_value', { cash_flows: pre.net_cash_flow_usd_million, discount_rate_percent: 10, period: 'annual' })
    .structuredContent.result;
  expect(cfv.npv).toBeCloseTo(79.075883, 5);
  expect(pre.npv_usd_million).toBeCloseTo(cfv.npv / 1.1 ** 2.5, 9);
  expect(pre.npv_usd_million).toBeCloseTo(62.310658, 5);
});

const flows = f => ({
  production_mmbbl: f.map(v => (v > 0 ? 1 : 0)), price_usd_per_bbl: f.map(v => Math.max(v, 0)),
  opex_usd_million: f.map(() => 0), capex_usd_million: f.map(v => Math.max(-v, 0)), abandonment_usd_million: f.map(() => 0),
  tax_rate_percent: 0, expensed_fraction: 1, amortisation_years: 1, discount_rate_percent: 10,
});

test('rates exactly at 0 % and 500 % are single rates; an all-zero stream has none (review of #872, round 3)', () => {
  expect(call(flows([-100, 100])).structuredContent.result.irr_percent).toBe(0);
  // -1 + 6 / 6 = 0 at 500 %; -1 + 7 / 6 > 0 at 500 % and above 0 at 0 %.
  expect(call(flows([-1, 6])).structuredContent.result.irr_percent).toBeCloseTo(500, 9);
  expect(call(flows([-1, 7])).structuredContent.result.irr_percent).toBeNull();
  const zero = call(flows([0, 0])).structuredContent;
  expect(zero.result.irr_percent).toBeNull();
  expect(zero.warnings.join(' ')).toMatch(/zero in every year/);
});

// For y = 1 + r, multiply mid-year NPV by y^(n - 0.5) to get the polynomial
// with the flows as descending coefficients. Each different positive root gives one distinct rate.
test.each([
  // -(71y - 106)(69y - 103)(y - 2)/100 and the same polynomial without (y - 2).
  [[-48.99, 244.25, -401.72, 218.36], '3 rates', '49.2754, 49.2958, 100'],
  [[-48.99, 146.27, -109.18], '2 rates', '49.2754, 49.2958'],
  // -(3y - 4)^2 (y - 2) touches zero at one third and crosses at one.
  [[-9, 42, -64, 32], '2 rates', '33.3333, 100'],
  // -(y - 1)^2 (y - 6)^2 has a double root at each endpoint.
  [[-1, 14, -61, 84, -36], '2 rates', '0, 500'],
])('withholds the IRR and lists distinct rates for %j', (net, count, rates) => {
  const { result, warnings } = call(flows(net)).structuredContent;
  expect(result.irr_percent).toBeNull();
  expect(warnings.join(' ')).toContain(`zero at ${count} between 0 % and 500 % a year (${rates} %)`);
});

test.each([
  [0, [-9, 42, -64, 32]],
  [21, [-7.11, 33.18, -50.56, 25.28]],
])('decimal production preserves both rates at %i %% tax', (tax_rate_percent, net) => {
  // 0.68 × 75 − 9 = 42 and 0.6 × 75 − 13 = 32. Full expensing multiplies
  // the entire polynomial -(3y - 4)^2 (y - 2) by the same after-tax fraction.
  const args = {
    production_mmbbl: [0, 0.68, 0, 0.6], price_usd_per_bbl: [75, 75, 75, 75],
    opex_usd_million: [0, 9, 0, 13], capex_usd_million: [9, 0, 64, 0], abandonment_usd_million: [0, 0, 0, 0],
    tax_rate_percent, expensed_fraction: 1, amortisation_years: 1, discount_rate_percent: 10,
  };
  const { result, warnings } = call(args).structuredContent;
  expect(result.irr_percent).toBeNull();
  expect(warnings.join(' ')).toContain('zero at 2 rates between 0 % and 500 % a year (33.3333, 100 %)');
  expect(result.revenue_usd_million).toEqual([0, 51, 0, 45]);
  expect(result.net_cash_flow_usd_million).toEqual(net);

  // A genuine increase in the second flow lifts the minimum above zero.
  const higher = call({ ...args, opex_usd_million: [0, 8.999999999999998, 0, 13] }).structuredContent;
  expect(higher.result.irr_percent).toBeCloseTo(100, 9);
});

test('a repeating amortisation share preserves the stationary rate before display rounding', () => {
  // Deductions [3, 3, 109/3, 200/3] give net flows (5/6) × [-9, 60, -112, 64].
  // The polynomial is -(5/6)(3y - 4)^2 (y - 4).
  const { result, warnings } = call({
    production_mmbbl: [0, 1, 0, 1], price_usd_per_bbl: [0, 97, 0, 40],
    opex_usd_million: [0, 0, 23, 0], capex_usd_million: [9, 0, 100, 0], abandonment_usd_million: [0, 0, 0, 0],
    tax_rate_percent: 50, expensed_fraction: 0, amortisation_years: 3, discount_rate_percent: 10,
  }).structuredContent;
  expect(result.irr_percent).toBeNull();
  expect(warnings.join(' ')).toContain('zero at 2 rates between 0 % and 500 % a year (33.3333, 300 %)');
  expect(result.net_cash_flow_usd_million).toEqual([-7.5, 50, -280 / 3, 160 / 3]);
});

test('decimal revenue equal to opex contributes neither cash nor a profitable year', () => {
  const { result } = call({
    ...flows([0]), production_mmbbl: [0.68], price_usd_per_bbl: [75], opex_usd_million: [51],
  }).structuredContent;
  expect(result.economic_life_years).toBe(0);
  expect(result.net_cash_flow_usd_million).toEqual([0]);
});

test('refuses a tax total outside the output range even when net cash is zero', () => {
  const { compute } = toolNamed(name);
  expect(() => compute({ ...flows([1e308, 1e308]), tax_rate_percent: 100 })).toThrow(/outside the numeric range/);
});

test('a single stationary zero is one rate, even with zero years on either side', () => {
  // -(3y - 4)^2. A zero flow at either end leaves the positive roots unchanged.
  const { result } = call(flows([0, -9, 24, -16, 0])).structuredContent;
  expect(result.irr_percent).toBeCloseTo(100 / 3, 9);
});

test('a second positive rate above 500 % prevents agreement with cash_flow_value', () => {
  // -10(y - 1.2)(y - 7) has rates of 20 % and 600 %.
  const { result } = call(flows([-10, 82, -84])).structuredContent;
  expect(result.irr_percent).toBeCloseTo(20, 9);
  const cfv = server().call('cash_flow_value', {
    cash_flows: result.net_cash_flow_usd_million, discount_rate_percent: 10, period: 'annual',
  }).structuredContent.result;
  expect(cfv.irr_per_period).toBeNull();
  expect(cfv.rates_per_period[1]).toBeCloseTo(6, 9);
  const { entry } = server().call('tool_details', { tool: name }).structuredContent.result;
  expect(entry.checked_against.comparator).toMatch(/only one nonnegative rate.*above 500 %/i);
});

test('direct calls enforce the server schema for every numeric input and missing series', () => {
  const { compute } = toolNamed(name);
  for (const [key, value] of Object.entries({ ...FIELD, first_year_offset_years: 0 })) {
    for (const bad of [true, false, null, NaN, Infinity, '1+2j', 'P1D', '2026-12-30', new Date(0), '1x', {}]) {
      const input = Array.isArray(value) ? [bad, ...value.slice(1)] : bad;
      expect(() => compute({ ...FIELD, [key]: input })).toThrow(new RegExp(key));
    }
    if (Array.isArray(value)) {
      const { [key]: missing, ...rest } = FIELD;
      expect(() => compute(rest)).toThrow(new RegExp(key));
    }
  }
});

test('withholds a simple rate when another interval cannot be resolved', () => {
  // -(y^2 - 2)^2 (y - 2) has an irrational double root at sqrt(2) and a simple root at 2.
  const args = flows([-1, 2, 4, -8, -4, 8]);
  const { result, warnings } = call(args).structuredContent;
  expect(result.irr_percent).toBeNull();
  expect(warnings.join(' ')).toMatch(/cannot establish a unique rate/);
  const { answer } = require('../../scripts/mcp/report-tools/after_tax_field_value.js');
  expect(answer(args, result, String)).toMatch(/no single rate of return is given .*see the warnings/);
});

test('a missing year in any direct-call series is refused by name', () => {
  const { compute } = toolNamed(name);
  for (const [key, series] of Object.entries(FIELD)) {
    if (!Array.isArray(series)) continue;
    for (const index of [0, 2, 4]) {
      const sparse = [...series];
      delete sparse[index];
      expect(() => compute({ ...FIELD, [key]: sparse })).toThrow(new RegExp(key));
    }
  }
});

test('payback is the first recovery of the undiscounted net flow, interpolated in its year (worldenergydata#3038)', () => {
  // Hand check of the tool example: cumulative net -122.28, -26.535, 43.14 at the ends of years 0 to 2,
  // so payback = 2 + 26.535 / 69.675 years.
  const { result: r, warnings } = call(FIELD).structuredContent;
  expect(r.payback_years).toBeCloseTo(2 + 26.535 / 69.675, 9);
  expect(r.payback_years).toBeCloseTo(2.38084, 5);
  expect(warnings.join(' ')).not.toMatch(/payback/i);
  // The engine docstring case: flows -100, 60, 60 give 2 + 40 / 60 years. At zero tax, zero opex
  // and all capex expensed, the net flow is revenue - capex.
  const simple = {
    production_mmbbl: [0, 1, 1], price_usd_per_bbl: [60, 60, 60], opex_usd_million: [0, 0, 0],
    capex_usd_million: [100, 0, 0], abandonment_usd_million: [0, 0, 0],
    tax_rate_percent: 0, expensed_fraction: 1, amortisation_years: 1, discount_rate_percent: 10,
  };
  expect(call(simple).structuredContent.result.payback_years).toBeCloseTo(2 + 40 / 60, 12);
});

test('payback is null when the spend is not recovered, and 0 when the cumulative is never negative', () => {
  const lost = call({ ...FIELD, capex_usd_million: [400, 0, 0, 0, 0] }).structuredContent;
  expect(lost.result.payback_years).toBeNull();
  expect(lost.warnings.join(' ')).toMatch(/payback is not given: the undiscounted net cash flow does not recover/i);
  const none = call({ ...FIELD, capex_usd_million: [0, 0, 0, 0, 0], opex_usd_million: [0, 0, 0, 0, 0],
    abandonment_usd_million: [0, 0, 0, 0, 0] }).structuredContent.result;
  expect(none.payback_years).toBe(0);
});

test('payback warns when late spend turns the cumulative negative again after the first recovery', () => {
  const { result: r, warnings } = call({ ...FIELD, abandonment_usd_million: [0, 0, 0, 0, 200] }).structuredContent;
  expect(r.payback_years).toBeCloseTo(2 + 26.535 / 69.675, 9);
  expect(warnings.join(' ')).toMatch(/cumulative net cash flow falls below zero again in year 4/i);
});
