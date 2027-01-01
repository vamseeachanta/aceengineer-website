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

  test('no rate of return with two positive rates or none; payback not reached or not applicable', () => {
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

  test('two roots in one scan interval rule out a unique IRR', () => {
    // In y = 1 + r the factors are (y - 1.002)(y - 1.004)(y - 1.1).
    const { result } = run({ ...tool.example, cash_flows: [-1250000, 3882500, -4015760, 1383261], discount_rate_percent: 8 });
    expect(result.irr_per_period).toBeNull();
    expect(result.rates_per_period.map(r => Number(r.toFixed(9)))).toEqual([0.002, 0.004, 0.1]);
  });

  test.each(['annual', 'monthly'])('a fourth-order root rules out selecting 20% for %s flows', period => {
    // -10000 (y - 1.1)^4 (y - 1.2) in y = 1 + r: 10 % and 20 % are both rates, so none is selected.
    const cash_flows = [-10000, 56000, -125400, 140360, -78529, 17569.2];
    const { result, warnings } = run({ cash_flows, discount_rate_percent: 10, period });
    expect(result.rates_per_period).toEqual([expect.closeTo(0.1, 12), expect.closeTo(0.2, 12)]);
    expect(result.irr_per_period).toBeNull();
    expect(result.irr_annual).toBeNull();
    expect(result.irr_note).toMatch(/not unique/);
    expect(warnings).toContainEqual(expect.stringContaining(result.irr_note));
  });

  test('isolated fourth- and third-order roots each give a unique IRR', () => {
    // -10000 (y - 1.1)^4 = -10000 y^4 + 44000 y^3 - 72600 y^2 + 53240 y - 14641.
    const fourth = run({ ...tool.example, cash_flows: [-10000, 44000, -72600, 53240, -14641] }).result;
    expect(fourth.rates_per_period).toHaveLength(1);
    expect(fourth.irr_per_period).toBeCloseTo(0.1, 12);
    expect(fourth.irr_annual).toBeCloseTo(0.1, 12);
    // -(y - 1.1)^3 = -y^3 + 3.3 y^2 - 3.63 y + 1.331: bisection in floats stopped at 10.0005 %.
    const third = run({ ...tool.example, cash_flows: [-1, 3.3, -3.63, 1.331] }).result;
    expect(third.irr_per_period).toBeCloseTo(0.1, 12);
  });

  test('a fourth-order root near a grid point rules out selecting 20% alone', () => {
    // -0.03 (27y - 31)^4 (5y - 6) in y = 1 + r. Rounding P' on the grid can reverse its sign.
    const cash_flows = [-79716.15, 461763.18, -1069836.66, 1239228.72, -717665.19, 166233.78];
    const { result } = run({ ...tool.example, cash_flows });
    expect(result.rates_per_period).toEqual([expect.closeTo(4 / 27, 12), expect.closeTo(1 / 5, 12)]);
    expect(result.irr_per_period).toBeNull();
    expect(result.irr_annual).toBeNull();
  });

  test('a zero derivative at a grid point keeps the repeated root beside it (review round 5 of #758)', () => {
    // -0.01 (150x - 149)^2 (306x - 307)(6x - 5) in x = 1/(1 + r): P(1) = 0.01 and P'(1) = 0 at grid point x = 1.
    const cash_flows = [-340785.35, 1434762.72, -2260269.36, 1579392, -413100];
    const { result } = run({ ...tool.example, cash_flows });
    expect(result.rates_per_period).toEqual([
      expect.closeTo(-1 / 307, 12), expect.closeTo(1 / 149, 9), expect.closeTo(1 / 5, 12)]);
    expect(result.irr_per_period).toBeNull();
    expect(result.irr_annual).toBeNull();
    // Mirror on the right of x = 1: (150x - 151)^2 (6x - 5)(294x - 293), P(1) = 1 and P'(1) = 0.
    const right = run({ ...tool.example, cash_flows: [33403465, -139966128, 219411864, -152539200, 39690000] }).result;
    expect(right.rates_per_period).toEqual([
      expect.closeTo(-1 / 151, 9), expect.closeTo(1 / 293, 9), expect.closeTo(1 / 5, 12)]);
    expect(right.irr_per_period).toBeNull();
  });

  test('two stationary points in one scan interval keep the root between them (review round 6 of #758)', () => {
    // -0.09 (27 - 31x)^4 (50 - 57x) in x = 1/(1 + r): rates 4/27 and 7/50 (14 %). P' is zero at x = 27/31
    // and x = 7739/8835, both between grid points 1980 and 1981, and has the same sign at both grid points.
    const cash_flows = [-2391484.5, 13709406.33, -31436112.96, 36041939.82, -20661250.14, 4737662.73];
    const { result } = run({ ...tool.example, cash_flows });
    expect(result.rates_per_period).toEqual([expect.closeTo(0.14, 12), expect.closeTo(4 / 27, 12)]);
    expect(result.irr_per_period).toBeNull();
    expect(result.irr_annual).toBeNull();
  });

  test('a stationary point with a tiny residual is not a root unless the root repeats (review round 7 of #758)', () => {
    // -(100 - 101x)^2 ((65 - 66x)^2 + 0.01) - (1 - x)^10 in x = 1/(1 + r): both terms are at most zero and
    // vanish at different x, so no rate breaks even. P(100/101) = -1/101^10.
    const none = run({ ...tool.example, cash_flows: [-42250101, 171145212, -259975372.01, 175515900, -44435766, 252, -210, 120, -45, 10, -1] }).result;
    expect(none.rates_per_period).toEqual([]);
    expect(none.irr_per_period).toBeNull();
    expect(none.irr_annual).toBeNull();
    // Without the (1 - x)^10 term the double root at x = 100/101 is real: 1 %.
    const twin = run({ ...tool.example, cash_flows: [-42250100, 171145202, -259975327.01, 175515780, -44435556] }).result;
    expect(twin.rates_per_period).toEqual([expect.closeTo(0.01, 12)]);
    expect(twin.irr_per_period).toBeCloseTo(0.01, 12);
    // The same false root times (x^2 + 1)^2: a repeated root that is not real does not confirm it.
    const complex = run({ ...tool.example, cash_flows: [-42250101, 171145212, -344475574.01, 517806324, -606636611.02, 522177264,
      -348847114.01, 175516524, -44436231, 502, -301, 140, -47, 10, -1] }).result;
    expect(complex.rates_per_period).toEqual([]);
    // Times (2 - 3x)^2 instead: only the real repeated root x = 2/3, 50 %, is a rate.
    const real = run({ ...tool.example, cash_flows: [-169000404, 1191582060, -3473894941.04, 5362074972.12, -4623712212.09,
      2112873300, -399925758, 5268, -3510, 1660, -529, 102, -9] }).result;
    expect(real.rates_per_period).toEqual([expect.closeTo(0.5, 12)]);
    expect(real.irr_per_period).toBeCloseTo(0.5, 12);
  });

  test('a sparse 600-flow stream is solved quickly (review round 7 of #758)', () => {
    // -1000 + 5000 x^599 = 0: r = 5^(1/599) - 1 a month, 5^(12/599) - 1 a year.
    const started = Date.now();
    const { result } = run({ cash_flows: [-1000, ...Array(598).fill(0), 5000], discount_rate_percent: 5, period: 'monthly' });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(result.rates_per_period).toEqual([expect.closeTo(5 ** (1 / 599) - 1, 12)]);
    expect(result.irr_annual).toBeCloseTo(5 ** (12 / 599) - 1, 12);
  });

  test('the same fourth-order root alone gives a unique IRR', () => {
    // -0.05 (27y - 31)^4 touches zero at y = 31/27.
    const cash_flows = [-26572.05, 122034.6, -210170.7, 160871.4, -46176.05];
    const { result } = run({ ...tool.example, cash_flows });
    expect(result.rates_per_period).toEqual([expect.closeTo(4 / 27, 12)]);
    expect(result.irr_per_period).toBeCloseTo(4 / 27, 12);
  });

  test('a quadratic with discriminant -4 has no real IRR', () => {
    const { result } = run({ ...tool.example, cash_flows: [-1002101, 2204422, -1212322], discount_rate_percent: 8 });
    expect(result.rates_per_period).toEqual([]);
    expect(result.irr_per_period).toBeNull();
  });

  test('twelve equal monthly payments recover the investment despite rounding', () => {
    const cash_flows = [-1000, ...Array(12).fill(1000 / 12)];
    const { result } = run({ cash_flows, discount_rate_percent: 0, period: 'monthly' });
    expect(result).toMatchObject({
      payback_status: 'reached', payback_periods: 12, payback_years: 1, payback_falls_below_zero_again_at: null,
    });
  });

  test('exact decimal recovery counts as payback, a one-cent shortfall does not', () => {
    const recovery = last => run({ ...tool.example, cash_flows: [-1000, 333.33, 333.33, last, 50], discount_rate_percent: 6 }).result;
    expect(recovery(333.34)).toMatchObject({ payback_periods: 3, payback_years: 3 });
    expect(recovery(333.33).payback_years).toBe(4);
  });

  test('both advertised IRR endpoints are included', () => {
    for (const [cost, income] of [[1000000, 1], [1, 1000000]]) {
      const { result } = run({ ...tool.example, cash_flows: [-cost, income], discount_rate_percent: 8 });
      expect(result.rates_per_period).toEqual([income / cost - 1]);
    }
  });

  test('an all-zero stream breaks even at every rate', () => {
    const { result, warnings } = run({ ...tool.example, cash_flows: [0, 0] });
    expect(result.irr_per_period).toBeNull();
    expect(result.irr_note).toMatch(/indeterminate.*every rate/i);
    expect(warnings[0]).toContain(result.irr_note);
  });

  test('the tool and catalogue explain why 20% is selected over -50%', () => {
    const { result } = run({ ...tool.example, cash_flows: [-100, 170, -60] });
    expect(result.rates_per_period.map(r => Number(r.toFixed(9)))).toEqual([-0.5, 0.2]);
    expect(result.irr_per_period).toBeCloseTo(0.2, 12);
    for (const text of [tool.description, tool.catalog.page.summary, tool.evidence.known_limits.join(' ')]) {
      expect(text).toMatch(/only nonnegative|sole nonnegative/i);
    }
  });

  test('a coefficient 10^283 times smaller than the largest keeps its value (round 8, point 1)', () => {
    // a - b x^n has the one root x = (a / b)^(1/n), so the rate is (b / a)^(1/n) - 1 = 10^(283 / n) - 1.
    for (const [n, period] of [[599, 'monthly'], [99, 'annual']]) {
      const flows = [1e-270, ...Array(n - 1).fill(0), -1e13];
      const { result } = run({ cash_flows: flows, discount_rate_percent: 5, period });
      const exact = 10 ** (283 / n) - 1; // 1.96793298 for n = 599, 721.08090 for n = 99
      expect(result.rates_per_period).toHaveLength(1);
      expect(result.irr_per_period / exact - 1).toBeLessThan(1e-9);
      expect(exact / result.irr_per_period - 1).toBeLessThan(1e-9);
    }
  });

  test('a root of order 5 or 20 on the grid point x = 1 does not hide the root beside it (round 8, point 2)', () => {
    const times = (p, q) => p.reduce((r, a, i) => { q.forEach((b, j) => { r[i + j] += a * b; }); return r; }, Array(p.length + q.length - 1).fill(0));
    const stream = (m, linear) => Array(m).fill([1, -1]).reduce(times, linear);
    // (1 - x)^m (500 - 501 x): rates 0 and 501/500 - 1 = 0.2 %, two at or above zero, so none is selected.
    for (const m of [5, 6, 20]) {
      const { result } = run({ ...tool.example, cash_flows: stream(m, [500, -501]) });
      expect(result.rates_per_period.map(r => Number(r.toFixed(9)))).toEqual([0, 0.002]);
      expect(result.irr_per_period).toBeNull();
    }
    // (1 - x)^5 (502 - 501 x): rates 501/502 - 1 = -0.199 % and 0; 0 is the only one at or above zero.
    const { result } = run({ ...tool.example, cash_flows: stream(5, [502, -501]) });
    expect(result.rates_per_period).toHaveLength(2);
    expect(result.rates_per_period[0]).toBeCloseTo(-1 / 502, 9);
    expect(result.irr_per_period).toBeCloseTo(0, 9);
  });

  test('the result says it is arithmetic, not investment advice', () => {
    expect(run(tool.example).validity_range[0]).toMatch(/not investment advice/);
  });
});
