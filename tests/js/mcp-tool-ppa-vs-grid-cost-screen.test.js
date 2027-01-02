/**
 * ppa_vs_grid_cost_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand from the levelised escalating price and the hourly min(load, supply) match, as in
 * the #8068 engine tests of digitalmodel. No expected value is read from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const CASE = {
  contract_price_per_mwh: 50, term_years: 3, escalation_pct: 2, load_shape_mwh: [10, 10, 10, 10], region: 'synthetic region',
  carbon_free_shape_mwh: [0, 5, 10, 20], discount_rate: 0.07, grid_price_per_mwh: 55, emission_factor_t_per_mwh: 0.4,
};
// Prices 50, 51, 52.02; discount factors 1/1.07, 1/1.07^2, 1/1.07^3.
const D = [1 / 1.07, 1 / 1.07 ** 2, 1 / 1.07 ** 3];
const LEVELISED = (50 * D[0] + 51 * D[1] + 52.02 * D[2]) / (D[0] + D[1] + D[2]);

describe('ppa_vs_grid_cost_screen', () => {
  const tool = TOOLS.find(t => t.name === 'ppa_vs_grid_cost_screen');
  const { call } = server();
  const ok = args => call('ppa_vs_grid_cost_screen', args).structuredContent;

  test('the tool is listed, ports the digitalmodel screen and its example is the hand-check contract', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.economics.ppa_vs_grid_screen.ppa_vs_grid_cost_screen']);
  });

  test('its report labels load and match every other tool file that shares a field (term_years, discount_rate)', () => {
    const { reportToolFiles } = require('../../scripts/mcp/report-tool-files');
    const own = require('../../scripts/mcp/report-tools/ppa_vs_grid_cost_screen').labels;
    for (const [tool, file] of Object.entries(reportToolFiles())) {
      for (const [key, entry] of Object.entries(file.labels || {})) {
        if (tool !== 'ppa_vs_grid_cost_screen' && Object.hasOwn(own, key)) expect([tool, key, own[key]]).toEqual([tool, key, entry]);
      }
    }
    expect(() => require('../../scripts/mcp/report-labels')).not.toThrow();
  });

  test('hand check: 133.7382 / 2.624316 = 50.961 USD/MWh, 4.039 USD/MWh below a flat 55 USD/MWh grid price', () => {
    const r = ok(CASE).result;
    expect(r.levelised_contract_usd_per_mwh).toBeCloseTo(LEVELISED, 12);
    expect(r.levelised_contract_usd_per_mwh).toBeCloseTo(50.961, 3);
    expect(r.levelised_grid_usd_per_mwh).toBeCloseTo(55, 12);
    expect(r.premium_over_grid_usd_per_mwh).toBeCloseTo(LEVELISED - 55, 12);
  });

  test('hourly match: min(10, 0) + min(10, 5) + 10 + 10 = 25 of 40 MWh, 62.5 %, 25 x 0.4 = 10 t CO2e', () => {
    const r = ok(CASE).result;
    expect(r.load_mwh).toBe(40);
    expect(r.matched_mwh).toBe(25);
    expect(r.match_pct).toBeCloseTo(62.5, 12);
    expect(r.avoided_tco2e).toBeCloseTo(10, 12);
    expect(r.basis_risk_band).toMatch(/^not established/);
    expect(r.price_basis).toBe('not established');
  });

  test('without a grid price or an emission factor those results are null; zero escalation at zero rate is the price', () => {
    const { grid_price_per_mwh, emission_factor_t_per_mwh, ...rest } = CASE;
    const r = ok({ ...rest, escalation_pct: 0, discount_rate: 0 }).result;
    expect(r.levelised_contract_usd_per_mwh).toBeCloseTo(50, 12);
    expect(r.levelised_grid_usd_per_mwh).toBeNull();
    expect(r.premium_over_grid_usd_per_mwh).toBeNull();
    expect(r.avoided_tco2e).toBeNull();
  });

  test('a named source is echoed and its warning drops', () => {
    const out = ok({ ...CASE, price_basis: ' caller tariff, retrieved 2026-12-26 ', emission_basis: 'caller factor' });
    expect(out.result.price_basis).toBe('caller tariff, retrieved 2026-12-26');
    expect(out.warnings.join(' ')).not.toMatch(/price_basis not given|emission_basis not given/);
    expect(ok(CASE).warnings.join(' ')).toMatch(/price_basis not given.*emission_basis not given/);
  });
});
