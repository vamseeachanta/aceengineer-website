'use strict';

const { server } = require('./mcp-tools/_helpers');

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

test('no rate of return when the value keeps its sign from 0 % to 500 %', () => {
  const { result: r, warnings } = call({ ...FIELD, capex_usd_million: [0, 0, 0, 0, 0] }).structuredContent;
  expect(r.irr_percent).toBeNull();
  expect(warnings.join(' ')).toMatch(/No rate of return/);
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
  expect(text).toMatch(/same sign at 0 % and 500 %.*there may be none or several/);
  expect(text).not.toMatch(/keeps its sign/);
});
