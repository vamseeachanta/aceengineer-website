/**
 * cash_flow_value: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('cash_flow_value', () => {
  const tool = TOOLS.find(t => t.name === 'cash_flow_value');
  const { call } = server();
  const run = args => call(tool.name, args).structuredContent;

  test('the invented example agrees with the hand calculation', () => {
    const { result } = run(tool.example);
    const npv = -1000 + 300 / 1.1 + 400 / 1.1 ** 2 + 500 / 1.1 ** 3 + 200 / 1.1 ** 4;
    expect(result.npv).toBeCloseTo(npv, 9); // 115.566
    expect(result.npv).toBeCloseTo(115.56587664777, 9);
    // At the IRR the NPV is zero.
    const i = result.irr_per_period;
    expect([-1000, 300, 400, 500, 200].reduce((s, cf, t) => s + cf / (1 + i) ** t, 0)).toBeCloseTo(0, 9);
    expect(result).toMatchObject({ payback_status: 'reached', payback_periods: 3, payback_years: 3, payback_falls_below_zero_again_at: null });
  });

  test('a monthly stream is discounted at (1 + r)^(1/12) - 1, stated', () => {
    const envelope = run({ cash_flows: [-100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 110], discount_rate_percent: 10, period: 'monthly' });
    expect(envelope.result.discount_rate_per_period).toBeCloseTo(1.1 ** (1 / 12) - 1, 15);
    expect(envelope.result.npv).toBeCloseTo(0, 9); // 110 one year later at 10 % a year
    expect(envelope.assumptions.join(' ')).toMatch(/0\.797414 % per month/);
  });

  test('no rate of return when there are several or none; payback not reached or not applicable', () => {
    const two = run({ cash_flows: [-100, 230, -132], discount_rate_percent: 5, period: 'annual' });
    expect(two.result.irr_per_period).toBeNull();
    expect(two.result.rates_per_period.map(r => Number(r.toFixed(9)))).toEqual([0.1, 0.2]);
    expect(two.warnings[0]).toMatch(/not unique/);
    const never = run({ cash_flows: [-5000, 1000, 1000, 1000], discount_rate_percent: 7, period: 'annual' }).result;
    expect(never).toMatchObject({ payback_status: 'not_reached', payback_periods: null });
    expect(never.irr_per_period).toBeLessThan(0); // the single rate is negative: the stream loses money
    expect(never.payback_note).toBe('not reached within 4 periods');
    const none = run({ cash_flows: [100, 200, 300], discount_rate_percent: 8, period: 'annual' }).result;
    expect(none.payback_status).toBe('not_applicable');
  });

  test('a double root and leading zero flows give the one rate (review of #468)', () => {
    // -100 + 400/2 - 400/4 = 0: the root at 100 % touches zero without a sign change.
    const double = run({ cash_flows: [-100, 400, -400], discount_rate_percent: 10, period: 'annual' }).result;
    expect(double.irr_per_period).toBeCloseTo(1, 9);
    expect(double.rates_per_period).toHaveLength(1);
    // 100 zero flows first: P(x) = x^100 Q(x) underflowed to zero all over the scan.
    const late = run({ cash_flows: [...Array(100).fill(0), -100, 110], discount_rate_percent: 10, period: 'annual' }).result;
    expect(late.irr_per_period).toBeCloseTo(0.1, 12);
    expect(late.rates_per_period).toHaveLength(1);
    // Two close but distinct roots stay two rates: (x - 1/1.1)(x - 1/1.2) has no touching root.
    const two = run({ cash_flows: [-100, 230, -132], discount_rate_percent: 10, period: 'annual' }).result;
    expect(two.rates_per_period.map(r => Number(r.toFixed(9)))).toEqual([0.1, 0.2]);
  });

  test('the result says it is arithmetic, not investment advice', () => {
    expect(run(tool.example).validity_range[0]).toMatch(/not investment advice/);
  });
});
