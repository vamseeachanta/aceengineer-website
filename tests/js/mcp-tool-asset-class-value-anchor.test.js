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

  test('a long bond: the duration gap beyond 50 % is not called a reversion term (after-merge read of #554, point 1)', () => {
    const inputs = { nominal_yield: 0.058, expected_inflation: 0.02, neutral_real_rate: 0.01, modified_duration: 20 };
    const envelope = run({ asset_class: 'bonds', horizon_years: 10, scenarios: scenarios(), inputs });
    const real = 1.058 / 1.02 - 1; // 0.0372549 = 3.725 %/yr
    expect(envelope.result.price_vs_anchor_pct).toBeCloseTo(-20 * (real - 0.01) * 100, 9); // -54.51 %
    expect(envelope.result.price_vs_anchor_pct).toBeCloseTo(-54.5098, 4);
    expect(envelope.result.base_pct_per_yr).toBeCloseTo(real * 100, 9); // the Fisher yield alone
    expect(envelope.warnings.join(' ')).not.toMatch(/reversion term/);
    expect(envelope.warnings).toEqual(['The duration estimate puts the base price more than 50 % below its anchor; '
      + 'this gap is reported only and is not part of the return.']);
  });

  test('a reverting class keeps the reversion warning beyond 50 %', () => {
    const { warnings } = run(tool.example); // CAPE 30 / 17: gap 76.47 %
    expect(warnings).toContain('The base price is more than 50 % above its anchor; the reversion term dominates the return.');
  });

  describe('accepted input domain: finite JSON numbers inside the stated bounds, for every input', () => {
    const bond = { nominal_yield: 0.045, expected_inflation: 0.025, neutral_real_rate: 0.01, modified_duration: 7 };
    const reply = inputs => call(tool.name, { asset_class: 'bonds', horizon_years: 10, scenarios: scenarios(), inputs });
    test.each([
      ['true', true], ['null (JSON NaN)', null], ['text', '0.045'], ['date text', '2026-12-26'],
      ['an array', [0.045]], ['an object', { re: 0.045, im: 1 }],
    ])('%s for any bond input is refused', (_, bad) => {
      for (const key of Object.keys(bond)) {
        const r = reply({ ...bond, [key]: bad });
        expect(r.isError).toBe(true);
        expect(r.content[0].text).toMatch(new RegExp(`inputs\\.${key}: must be a number`));
      }
    });
    test('a fully missing input is refused by name', () => {
      const { modified_duration, ...rest } = bond;
      const r = reply(rest);
      expect(r.isError).toBe(true);
      expect(r.content[0].text).toMatch(/needs modified_duration/);
    });
  });

  test.each([
    ['gold, cpi 1e-300 with the largest price and base CPI', 'gold',
      { nominal_price: 1e9, cpi: 1e-300, cpi_base: 1e6, real_price_long_run_mean: 1500, carry_yield: 0, real_drift: 0.005 }],
    ['housing, rent_to_price 1e-320', 'housing',
      { rent_to_price: 1e-320, rent_to_price_long_run_mean: 0.05, cost_ratio: 0.3, real_rent_growth: 0.01, price_to_income: 5, price_to_income_long_run_mean: 4 }],
  ])('an overflowed price gap is refused as the engine refuses it, not given as -100 %%/yr: %s', (_, cls, inputs) => {
    const r = call(tool.name, { asset_class: cls, horizon_years: 10, scenarios: scenarios(), inputs });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/the price gap must be finite/);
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
