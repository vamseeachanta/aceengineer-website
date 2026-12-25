/**
 * asset_class_value_anchor: tests specific to this tool. Shared checks run in mcp-server.test.js;
 * engine parity runs in tests/parity/mcp-parity.test.js against assethold main.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const scenarios = (hi = {}, po = {}) => [
  { name: 'base', basis: 'invented' },
  { name: 'higher_inflation', basis: 'invented', overrides: hi },
  { name: 'policy_normalised', basis: 'invented', overrides: po },
];

describe('asset_class_value_anchor', () => {
  const tool = TOOLS.find(t => t.name === 'asset_class_value_anchor');
  const { call } = server();
  const run = args => call(tool.name, args).structuredContent;

  test('equities: the CAPE gap closes over the horizon (hand calculation)', () => {
    const { result } = run(tool.example);
    expect(result.price_vs_anchor_pct).toBeCloseTo((30 / 17 - 1) * 100, 9); // 76.471 %
    expect(result.base_pct_per_yr).toBeCloseTo((1.015 * 1.015 * (30 / 17) ** -0.1 - 1) * 100, 9); // -2.666 %/yr
    expect(result.base_pct_per_yr).toBeCloseTo(-2.666, 3);
    expect(result.high_pct_per_yr).toBeCloseTo((1.015 * 1.015 * (25 / 17) ** -0.1 - 1) * 100, 9);
    expect(result.low_pct_per_yr).toBe(result.base_pct_per_yr);
  });

  test('bonds held to maturity return the Fisher real yield; the duration gap is reported, not reverted', () => {
    const { result } = run({ asset_class: 'bonds', horizon_years: 10, scenarios: scenarios(),
      inputs: { nominal_yield: 0.045, expected_inflation: 0.025, neutral_real_rate: 0.01, modified_duration: 7 } });
    const real = 1.045 / 1.025 - 1;
    expect(result.price_reverts_to_anchor).toBe(false);
    expect(result.base_pct_per_yr).toBeCloseTo(real * 100, 9); // 1.951 %/yr
    expect(result.price_vs_anchor_pct).toBeCloseTo(-7 * (real - 0.01) * 100, 9);
  });

  test('cash has no price anchor', () => {
    const { result } = run({ asset_class: 'cash', horizon_years: 10, scenarios: scenarios({ expected_inflation: 0.035 }),
      inputs: { tbill_yield: 0.04, expected_inflation: 0.025, neutral_real_rate: 0.005 } });
    expect(result.price_vs_anchor_pct).toBeNull();
    expect(result.scenarios[1].real_return_pct_per_yr).toBeCloseTo((1.04 / 1.035 - 1) * 100, 9);
  });

  test('gold is restated in base-period money before it is compared with its mean real price', () => {
    const { result } = run({ asset_class: 'gold', horizon_years: 10, scenarios: scenarios(),
      inputs: { nominal_price: 2600, cpi: 320, cpi_base: 300, real_price_long_run_mean: 1500, carry_yield: 0, real_drift: 0.005 } });
    const realPrice = 2600 * 300 / 320; // 2437.5 USD
    expect(result.anchor).toEqual({ compares: 'real price in base-period money [USD]', today: realPrice, anchor: 1500 });
    expect(result.base_pct_per_yr).toBeCloseTo((1.005 * (realPrice / 1500) ** -0.1 - 1) * 100, 9);
  });

  test('the reply says that reversion is an assumption and that this is not advice', () => {
    const envelope = run(tool.example);
    const text = JSON.stringify(envelope);
    expect(text).toMatch(/Full reversion of the price to its anchor within 10 years is an assumption, not a finding/);
    expect(text).toMatch(/not advice on any security/);
    expect(text).toMatch(/locators of these references are not established/);
  });
});

describe('asset_class_value_anchor on the engine SYNTHETIC fixture', () => {
  const tool = TOOLS.find(t => t.name === 'asset_class_value_anchor');
  const { call } = server();
  test('cash, higher_inflation: the value of assethold test_fixture_cash_higher_inflation_value', () => {
    const golden = require('./fixtures/mcp-golden/asset_class_value_anchor.json').cases.find(c => /SYNTHETIC/.test(c.label));
    const { result } = call(tool.name, golden.arguments).structuredContent;
    expect(result.scenarios[1].real_return_pct_per_yr).toBeCloseTo((1.04 / 1.05 - 1) * 100, 12);
  });
});
