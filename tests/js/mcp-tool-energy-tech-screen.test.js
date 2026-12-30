/**
 * energy_tech_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand from the capital recovery factor and the fixed-charge-rate levelised cost, as in
 * tests/field_development/test_energy_tech_screen_8068.py of digitalmodel. No expected value is read from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const CASE = {
  technology: 'onshore wind (synthetic)', capacity_factor: 0.4, capex_usd_per_kw: 1000, fixed_om_usd_per_kw_yr: 20,
  variable_om_usd_per_mwh: 2, fuel_usd_per_mwh: 0, wacc: 0.07, life_years: 30,
};
// CRF = 0.07 x 1.07^30 / (1.07^30 - 1); E = 8760 x 0.4 / 1000 = 3.504 MWh/kW a year.
const G = 1.07 ** 30;
const CRF = 0.07 * G / (G - 1);

describe('energy_tech_screen', () => {
  const tool = TOOLS.find(t => t.name === 'energy_tech_screen');
  const { call } = server();
  const ok = args => call('energy_tech_screen', args).structuredContent;

  test('the tool is listed, ports the digitalmodel screen and its example is the hand-check plant', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.economics.energy_tech_screen.energy_tech_screen']);
  });

  test('hand check: CRF 0.0805864, 22.998 + 5.708 + 2.000 = 30.706 USD/MWh', () => {
    const r = ok(CASE).result;
    expect(r.capital_recovery_factor).toBeCloseTo(CRF, 14);
    expect(r.capital_recovery_factor).toBeCloseTo(0.0805864, 7);
    expect(r.annual_energy_mwh_per_kw).toBeCloseTo(3.504, 14);
    expect(r.components_usd_per_mwh.capital).toBeCloseTo(CRF * 1000 / 3.504, 11);
    expect(r.components_usd_per_mwh.fixed_om).toBeCloseTo(20 / 3.504, 12);
    expect(r.lcoe_usd_per_mwh).toBeCloseTo(CRF * 1000 / 3.504 + 20 / 3.504 + 2, 11);
    expect(r.lcoe_usd_per_mwh).toBeCloseTo(30.706, 3);
    expect(r.cost_basis).toBe('not established');
    expect(r.trl_risk_note).toMatch(/^not established: no technology readiness level was given/);
  });

  test('zero cost of capital gives CRF = 1/n; fuel adds one for one', () => {
    const r = ok({ ...CASE, wacc: 0, life_years: 20, fuel_usd_per_mwh: 28 }).result;
    expect(r.capital_recovery_factor).toBeCloseTo(0.05, 15);
    expect(r.lcoe_usd_per_mwh).toBeCloseTo(0.05 * 1000 / 3.504 + 20 / 3.504 + 2 + 28, 11);
  });

  test('half the capacity factor doubles the capital and fixed parts; the band spans every row', () => {
    const r = ok({ ...CASE, capacity_factor_range: [0.2, 0.5], wacc_range: [0.05, 0.09] }).result;
    const [low, ref, high] = r.sensitivity.capacity_factor;
    expect(ref.lcoe_usd_per_mwh).toBeCloseTo(r.lcoe_usd_per_mwh, 12);
    expect(low.lcoe_usd_per_mwh - 2).toBeCloseTo(2 * (r.lcoe_usd_per_mwh - 2), 11);
    expect(high.capacity_factor).toBe(0.5);
    const every = [r.lcoe_usd_per_mwh, ...r.sensitivity.capacity_factor.map(x => x.lcoe_usd_per_mwh),
      ...r.sensitivity.wacc.map(x => x.lcoe_usd_per_mwh)];
    expect(r.lcoe_band_usd_per_mwh).toEqual({ low: Math.min(...every), high: Math.max(...every) });
    expect(r.lcoe_band_usd_per_mwh.high).toBe(low.lcoe_usd_per_mwh);
  });

  test('a readiness level and a cost basis are echoed, not scored', () => {
    const out = ok({ ...CASE, trl: 6, cost_basis: 'caller source, retrieved 2026-12-26' });
    expect(out.result.trl).toBe(6);
    expect(out.result.cost_basis).toBe('caller source, retrieved 2026-12-26');
    expect(out.result.trl_risk_note).toMatch(/level 6 is not established here/);
    expect(out.warnings.join(' ')).not.toMatch(/cost_basis not given/);
    expect(ok(CASE).warnings.join(' ')).toMatch(/cost_basis not given/);
  });
});
