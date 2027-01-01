/**
 * lng_cargo_economics: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are hand arithmetic on synthetic inputs, not the tool.
 */
const { server } = require('./mcp-tools/_helpers');

// Synthetic inputs chosen for arithmetic only (no plant, price or route data).
const example = () => ({
  capacity_mtpa: 10,
  utilisation: 1,
  mmbtu_per_t: 50,
  capex_usd: 12e9,
  fuel_share: 0.2,
  om_usd_per_mmbtu: 0.6,
  contracted_share: 0.9,
  term_years: 20,
  discount_rate: 0.08,
  hh_usd_per_mmbtu: 4,
  hh_slope: 1.15,
  fee_usd_per_mmbtu: 3.5,
  cargo_m3: 100000,
  fill: 1,
  density_kg_m3: 500,
  charter_usd_per_d: 60000,
  boil_off_per_d: 0.001,
  one_way_days: 20,
  port_canal_usd: 300000,
  des_price_usd_per_mmbtu: 10,
});

const call = args => server().call('lng_cargo_economics', args).structuredContent;

describe('lng_cargo_economics', () => {
  test('output, operating cost and cargo energy follow the hand arithmetic', () => {
    const r = call(example()).result;
    // E = 10 x 1e6 x 50 x 1 = 500e6 MMBtu a year.
    expect(r.annual_mmbtu).toBeCloseTo(500e6, 3);
    // Fuel 0.2 / 0.8 x 4 = 1.0; O&M 0.6; total 1.6 USD/MMBtu; O&M a year 0.6 x 500e6 = 3e8 USD.
    expect(r.operating_cost.fuel_usd_per_mmbtu).toBeCloseTo(1.0, 12);
    expect(r.operating_cost.total_usd_per_mmbtu).toBeCloseTo(1.6, 12);
    expect(r.operating_cost.power_usd_per_mmbtu).toBe(0);
    expect(r.operating_cost.fixed_usd_per_year).toBeCloseTo(3e8, 3);
    // Cargo 100000 x 1 x 500 / 1e3 x 50 = 2.5e6 MMBtu; 500e6 / 2.5e6 = 200 cargoes a year.
    expect(r.cargo_loaded_mmbtu).toBeCloseTo(2.5e6, 6);
    expect(r.cargoes_per_year).toBeCloseTo(200, 9);
    // FOB 1.15 x 4 + 3.5 = 8.1 USD/MMBtu.
    expect(r.sales.fob_usd_per_mmbtu).toBeCloseTo(8.1, 12);
  });

  test('shipping charges the round-trip charter, the port and the boil-off at FOB per delivered MMBtu', () => {
    const route = call(example()).result.route;
    const delivered = 2.5e6 * 0.999 ** 20;
    const lost = 2.5e6 - delivered;
    const ship = (60000 * 2 * 20 + 300000 + lost * 8.1) / delivered;
    expect(route.delivered_mmbtu).toBeCloseTo(delivered, 4);
    expect(route.shipping_usd_per_mmbtu).toBeCloseTo(ship, 10);
    expect(route.delivered_cost_usd_per_mmbtu).toBeCloseTo(8.1 + ship, 10);
    expect(route.margin_usd_per_mmbtu).toBeCloseTo(10 - 8.1 - ship, 10);
  });

  test('payback and break-even fee on the fixed fee', () => {
    const r = call(example()).result;
    const p = r.payback;
    // Cash 0.9 x 500e6 x 3.5 - 3e8 = 1.275e9 USD a year; simple 12e9 / 1.275e9 = 9.412 years.
    expect(p.annual_cash_usd).toBeCloseTo(1.275e9, 3);
    expect(p.simple_years).toBeCloseTo(12e9 / 1.275e9, 12);
    // At 8 %, 1.275e9 x annuity(13) = 1.275e9 x 7.9038 = 10.077e9 and annuity(14) 8.2442 gives 10.511e9: below 12e9,
    // while annuity(20) 9.8181 gives 12.518e9, so recovery falls between years 14 and 20.
    expect(p.discounted_years).toBeGreaterThan(14);
    expect(p.discounted_years).toBeLessThan(20);
    expect(p.cumulative_cash_usd_bn).toHaveLength(21);
    expect(p.cumulative_cash_usd_bn[0]).toBeCloseTo(-12, 12);
    expect(p.cumulative_cash_usd_bn[20]).toBeCloseTo(13.5, 12);
    // Simple break-even fee: (12e9 / 20 + 3e8) / 450e6 = 2.0 USD/MMBtu.
    expect(r.breakeven.simple_fee_usd_per_mmbtu).toBeCloseTo(2.0, 12);
  });

  test('a fee that does not repay in the term gives a null payback and a warning', () => {
    // Fee 1.0 (FOB 5.6): cash 4.5e8 - 3e8 = 1.5e8 USD a year; 12e9 / 1.5e8 = 80 years, past the 20-year term.
    const out = call({ ...example(), fee_usd_per_mmbtu: 1.0 });
    expect(out.result.payback.simple_years).toBeNull();
    expect(out.result.payback.discounted_years).toBeNull();
    expect(out.warnings.join(' ')).toMatch(/not recovered within term_years/);
  });

  test('a route without a port cost has no margin', () => {
    const args = example();
    delete args.port_canal_usd;
    const out = call(args);
    expect(out.result.route.margin_usd_per_mmbtu).toBeNull();
    expect(out.warnings.join(' ')).toMatch(/no margin/);
  });

  test('the return-leg charter is charged, and the doc and report say so', () => {
    const fs = require('fs');
    const path = require('path');
    const root = path.join(__dirname, '..', '..');
    // Return leg: 60000 x 20 = 1.2e6 USD over 2.5e6 x 0.999^20 delivered MMBtu = 0.489702 USD/MMBtu.
    const full = call(example()).result.route.shipping_usd_per_mmbtu;
    const delivered = 2.5e6 * 0.999 ** 20;
    expect(1.2e6 / delivered).toBeCloseTo(0.489702, 6);
    // Dropping half the charter (the return leg) lowers shipping by exactly that amount.
    const halfCharter = call({ ...example(), charter_usd_per_d: 30000 }).result.route.shipping_usd_per_mmbtu;
    expect(full - halfCharter).toBeCloseTo(1.2e6 / delivered, 10);
    const doc = fs.readFileSync(path.join(root, 'docs/mcp/tools/lng_cargo_economics.md'), 'utf8');
    const report = require(path.join(root, 'scripts/mcp/report-tools/lng_cargo_economics.js'));
    const still = report.plot({ q: () => '' }).still;
    for (const text of [doc, still]) {
      expect(text).not.toMatch(/ballast leg(,| are| is)? not covered|and the ballast leg['.,]|the ballast leg$/);
      expect(text).toMatch(/round.trip charter|charter for the round trip/);
    }
  });

  test('a field the engine would refuse is refused by name', () => {
    const refused = server().call('lng_cargo_economics', { ...example(), boil_off_per_d: 1 });
    expect(refused.isError).toBe(true);
    expect(JSON.stringify(refused.content)).toMatch(/boil_off_per_d/);
  });
});
