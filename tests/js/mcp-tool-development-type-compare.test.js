'use strict';

const { server } = require('./mcp-tools/_helpers');

const name = 'development_type_compare';
const call = args => server().call(name, args);

// Invented cases (no figures of ours). A is the after_tax_field_value tool example with its capex of 150 split over
// host, subsea and wells; B has a host 40 dearer, 10 % more recovery and opex 2 lower a year.
const A = {
  label: 'A', production_mmbbl: [0, 2, 1.5, 1, 0.5], uptime: 1,
  host_capex_usd_million: [100, 0, 0, 0, 0], subsea_capex_usd_million: [30, 0, 0, 0, 0],
  wells_capex_usd_million: [20, 0, 0, 0, 0], opex_usd_million: [0, 20, 18, 16, 14],
  interventions_per_year: [0, 0, 0, 0, 0], intervention_cost_usd_million: 0, abandonment_usd_million: [0, 0, 0, 0, 10],
};
const B = {
  ...A, label: 'B', production_mmbbl: [0, 2.2, 1.65, 1.1, 0.55],
  host_capex_usd_million: [140, 0, 0, 0, 0], opex_usd_million: [0, 18, 16, 14, 12],
};
const TERMS = { price_usd_per_bbl: 70, tax_rate_percent: 21, expensed_fraction: 0.85, amortisation_years: 5, discount_rate_percent: 10 };
const pv = flows => flows.reduce((s, c, i) => s + c / 1.1 ** (i + 0.5), 0);

test('case A equals the after_tax_field_value tool example', () => {
  const [a] = call({ cases: [A, B], ...TERMS }).structuredContent.result.cases;
  const single = server().call('after_tax_field_value', {
    production_mmbbl: A.production_mmbbl, price_usd_per_bbl: [70, 70, 70, 70, 70], opex_usd_million: A.opex_usd_million,
    capex_usd_million: [150, 0, 0, 0, 0], abandonment_usd_million: A.abandonment_usd_million,
    tax_rate_percent: 21, expensed_fraction: 0.85, amortisation_years: 5, discount_rate_percent: 10,
  }).structuredContent.result;
  expect(a.npv_usd_million).toBeCloseTo(single.npv_usd_million, 10);
  expect(a.npv_usd_million).toBeCloseTo(58.814788, 5);
  expect(a.break_even_recovery_factor).toBe(1);
  expect(a.break_even_uptime).toBe(1);
  Object.values(a.difference_by_line).forEach(v => expect(v).toBe(0));
});

test('the difference from the first case splits over the lines by hand', () => {
  const [a, b] = call({ cases: [A, B], ...TERMS }).structuredContent.result.cases;
  const split = b.difference_by_line;
  // Revenue: 0.1 x (140, 105, 70, 35) after 21 % tax.
  expect(split.revenue_delta_usd_million).toBeCloseTo(0.79 * pv([0, 14, 10.5, 7, 3.5]), 10);
  // Host +40 in year 0: 40 paid, 21 % of the deductions (0.85 x 40 at once, 0.15 x 40 / 5 a year) returned.
  expect(split.host_delta_usd_million).toBeCloseTo(-pv([40, 0, 0, 0, 0]) + 0.21 * pv([34 + 1.2, 1.2, 1.2, 1.2, 1.2]), 10);
  // Opex 2 lower in years 1 to 4, after tax.
  expect(split.opex_delta_usd_million).toBeCloseTo(0.79 * pv([0, 2, 2, 2, 2]), 10);
  ['subsea', 'wells', 'interventions', 'abandonment'].forEach(l => expect(split[`${l}_delta_usd_million`]).toBeCloseTo(0, 12));
  const total = Object.values(split).reduce((s, v) => s + v, 0);
  expect(total).toBeCloseTo(b.npv_usd_million - a.npv_usd_million, 10);
  expect(b.npv_usd_million).toBeCloseTo(55.146, 3);
  // B matches A at 1.015239 x its production (worldenergydata#3003).
  expect(b.break_even_recovery_factor).toBeCloseTo(1.015239, 6);
});

test('break-even price makes the case NPV zero', () => {
  const [a] = call({ cases: [A, B], ...TERMS }).structuredContent.result.cases;
  const atBreakEven = call({ cases: [A, B], ...TERMS, price_usd_per_bbl: a.break_even_price_usd_per_bbl })
    .structuredContent.result.cases[0];
  expect(atBreakEven.npv_usd_million).toBeCloseTo(0, 9);
});

test('uptime and interventions enter as stated', () => {
  const C = { ...A, label: 'C', uptime: 0.9, interventions_per_year: [0, 0, 2, 0, 0], intervention_cost_usd_million: 3 };
  const same = { ...A, label: 'same', production_mmbbl: [0, 1.8, 1.35, 0.9, 0.45], opex_usd_million: [0, 20, 24, 16, 14] };
  const [, c, s] = call({ cases: [A, C, same], ...TERMS }).structuredContent.result.cases;
  expect(c.npv_usd_million).toBeCloseTo(s.npv_usd_million, 10);
});

test('refuses one case, five cases, a repeated name and a short profile', () => {
  const refused = args => call(args).isError;
  expect(refused({ cases: [A], ...TERMS })).toBe(true);
  expect(refused({ cases: [A, B, { ...B, label: 'C' }, { ...B, label: 'D' }, { ...B, label: 'E' }], ...TERMS })).toBe(true);
  expect(call({ cases: [A, { ...B, label: 'A' }], ...TERMS }).content[0].text).toMatch(/own label/);
  expect(call({ cases: [A, { ...B, opex_usd_million: [0, 18] }], ...TERMS }).content[0].text)
    .toMatch(/opex_usd_million: give one value per year, 5 as in production_mmbbl/);
  expect(refused({ cases: [A, { ...B, uptime: 0 }], ...TERMS })).toBe(true);
});
