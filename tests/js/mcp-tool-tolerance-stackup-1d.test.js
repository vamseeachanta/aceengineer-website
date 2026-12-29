/**
 * tolerance_stackup_1d: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the closed forms of the linear stack written by hand, as in
 * tests/specialized/manufacturing/test_tolerance_stackup_8063.py of digitalmodel:
 * worst case = sum of the limits that widen (narrow) the gap; RSS half-band = sqrt(sum t^2);
 * Cp = (USL - LSL) / (6 sigma), Cpk = min(USL - mean, mean - LSL) / (3 sigma) (NIST/SEMATECH 6.1.6).
 * The erfc comparators are Python 3.12 math.erfc values (C library), not the tool's.
 * No expected value is read from the tool or the digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const CASE = {
  dimension_chain: [
    { name: 'housing', nominal: 30.5, tol: 0.2 },
    { name: 'spacer', nominal: 10, tol: 0.1, direction: -1 },
    { name: 'shaft', nominal: 20, tol: 0.2, direction: -1 },
  ],
  method: 'rss',
  lower_spec: 0,
  upper_spec: 1,
};

describe('tolerance_stackup_1d', () => {
  const tool = TOOLS.find(t => t.name === 'tolerance_stackup_1d');
  const { call } = server();
  const ok = args => call('tolerance_stackup_1d', args).structuredContent;

  test('the tool is listed, ports the digitalmodel function and its example is the three-link chain', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.specialized.manufacturing.tolerance_stackup.tolerance_stackup_1d']);
  });

  test('worst case 0.5 -/+ 0.5 and RSS 0.5 -/+ sqrt(0.04 + 0.01 + 0.04) = 0.3', () => {
    const r = ok(CASE).result;
    expect(r.gap_nominal).toBeCloseTo(0.5, 12);
    expect(r.worst_case.min).toBeCloseTo(0.0, 12);
    expect(r.worst_case.max).toBeCloseTo(1.0, 12);
    expect(r.worst_case.within_spec).toBe(true);
    expect(r.rss.half_band).toBeCloseTo(0.3, 12);
    expect(r.limits.min).toBeCloseTo(0.2, 12);
    expect(r.limits.max).toBeCloseTo(0.8, 12);
    // every link normal at 3 sigma: gap sigma = 0.3 / 3
    expect(r.rss.sigma).toBeCloseTo(0.1, 12);
    expect(r.rss.capability.cp).toBeCloseTo(1 / 0.6, 10);
    expect(r.rss.capability.cpk).toBeCloseTo(0.5 / 0.3, 10);
    // both tails at 5 sigma: 100 erfc(5 / sqrt 2)
    expect(r.rss.percent_out_of_spec / 5.733031437583892e-05).toBeCloseTo(1, 10);
    const shares = Object.fromEntries(r.variance_contribution.map(v => [v.name, v.percent]));
    expect(shares.housing).toBeCloseTo(400 / 9, 10);
    expect(shares.spacer).toBeCloseTo(100 / 9, 10);
  });

  test.each([
    [10.1, 10, { lower_spec: 0.1 }, true],
    [10.2, 10, { lower_spec: 0.2 }, true],
    [10, 10.1, { upper_spec: -0.1 }, true],
    [10.1, 10, { lower_spec: 0.100001 }, false],
    [10, 10.1, { upper_spec: -0.100001 }, false],
  ])('fixed gap %p minus %p against %j', (a, b, limits, passes) => {
    const dimension_chain = [{ nominal: a, tol: 0 }, { nominal: b, tol: 0, direction: -1 }];
    const r = ok({ dimension_chain, ...limits }).result;
    expect(r.worst_case.within_spec).toBe(passes);
    expect(r.rss.percent_out_of_spec).toBe(passes ? 0 : 100);
  });

  test.each([
    [10.1, 9.8, 0.1, { lower_spec: 0.1, upper_spec: 0.5 }, true],
    [10.6, 10, 0.3, { lower_spec: 0 }, true],
    [10, 10.6, 0.3, { upper_spec: 0 }, true],
    [10.599999999, 10, 0.3, { lower_spec: 0 }, false],
  ])('worst case for %p minus %p, each ±%p, against %j', (a, b, tol, limits, passes) => {
    const dimension_chain = [{ nominal: a, tol }, { nominal: b, tol, direction: -1 }];
    expect(ok({ dimension_chain, ...limits }).result.worst_case.within_spec).toBe(passes);
  });

  test('asymmetric deviations shift the RSS mean to the band centre', () => {
    const r = ok({ dimension_chain: [{ nominal: 10, plus: 0.3, minus: 0.1 }, { nominal: 4, plus: 0, minus: 0.2, direction: -1 }] }).result;
    expect(r.method).toBe('worst_case');
    expect(r.worst_case.max).toBeCloseTo(10.3 - 3.8, 12);
    expect(r.worst_case.min).toBeCloseTo(9.9 - 4.0, 12);
    expect(r.rss.mean).toBeCloseTo(10.1 - 3.9, 12);
    expect(r.rss.half_band).toBeCloseTo(Math.sqrt(0.2 ** 2 + 0.1 ** 2), 12);
    expect(r.worst_case.within_spec).toBeNull();
    expect(r.rss.percent_out_of_spec).toBeNull();
    expect(r.links[0].name).toBe('link 1');
  });

  test('a uniform link has sigma = half-band / sqrt 3 and a warning', () => {
    const out = ok({ dimension_chain: [{ nominal: 5, tol: 0.3, distribution: 'uniform' }] });
    expect(out.result.rss.sigma).toBeCloseTo(0.3 / Math.sqrt(3), 12);
    expect(out.warnings.join(' ')).toMatch(/half-band may differ from 3 gap sigma/);
  });

  test.each([
    [6, [
      { nominal: 10, tol: 0.2, sigma_level: 6 },
      { nominal: 6, tol: 0.1, distribution: 'uniform' },
      { nominal: 2, tol: 0.1, distribution: 'triangular' },
      { nominal: 1, tol: 0.1, distribution: 'triangular' },
    ], 0.07],
    [5, [
      { nominal: 10, tol: 0.05, sigma_level: 5 },
      { nominal: 2, tol: 0.04, distribution: 'triangular' },
      { nominal: 1, tol: 0.02, distribution: 'uniform' },
    ], 0.0045],
  ])('mixed links including a %i-sigma normal can give exactly 3 gap sigma', (_, dimension_chain, sumSquares) => {
    const out = ok({ dimension_chain });
    expect(out.result.rss.half_band).toBeCloseTo(Math.sqrt(sumSquares), 12);
    expect(3 * out.result.rss.sigma).toBeCloseTo(Math.sqrt(sumSquares), 12);
    expect(out.warnings.join(' ')).toMatch(/half-band may differ from 3 gap sigma/);
  });

  test('erfc agrees with the C library to 1e-13 relative across the series and fraction ranges', () => {
    const ref = [
      [-2, 1.9953222650189528], [0, 1.0], [0.5, 0.4795001221869535], [1, 0.15729920705028513],
      [1.5, 0.033894853524689274], [2, 0.004677734981047265], [2.5, 0.0004069520174449589], [2.999, 2.2230168599834058e-05], [3, 2.2090496998585438e-05],
      [5, 1.5374597944280351e-12], [10, 2.088487583762545e-45], [20, 5.3958656116079005e-176],
    ];
    for (const [x, v] of ref) expect(Math.abs(tool.erfc(x) - v) / v).toBeLessThan(1e-13);
  });
});
