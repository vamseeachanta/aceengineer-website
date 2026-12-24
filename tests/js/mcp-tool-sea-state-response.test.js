/**
 * sea_state_response: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('sea_state_response', () => {
  const tool = TOOLS.find(t => t.name === 'sea_state_response');
  const { call } = server();
  const run = args => call(tool.name, args).structuredContent;
  const flat = (periods, amplitude) => periods.map(p => ({ period_s: p, amplitude }));
  const pm = { hs_m: 3, tp_s: 10, spectrum: 'pierson_moskowitz', rao_unit: 'm/m', exposure_hours: 3 };

  test('a constant RAO c gives m0 = c^2 Hs^2 / 16 and a significant amplitude of c Hs / 2', () => {
    const one = run({ ...pm, rao: flat([3, 10, 40], 1) }).result;
    expect(one.response_m0).toBeCloseTo(9 / 16, 12);
    expect(one.significant_amplitude).toBeCloseTo(1.5, 12);
    const half = run({ ...pm, rao: flat([3, 10, 40], 0.5) }).result;
    expect(half.significant_amplitude).toBeCloseTo(0.75, 12);
    expect(half.response_period_tz_s).toBeCloseTo(one.response_period_tz_s, 12);
  });

  test('the share of the energy agrees with the closed-form Pierson-Moskowitz distribution', () => {
    // m0 below w is exp(-1.25 (wp / w)^4) of the total for the PM shape.
    const below = (tp, t) => Math.exp(-1.25 * (t / tp) ** 4);
    for (const [lo, hi] of [[3, 40], [4, 25], [2, 16]]) {
      const share = run({ ...pm, rao: flat([lo, 10, hi], 1) }).result.spectrum_share_covered;
      expect(share).toBeCloseTo(below(10, lo) - below(10, hi), 4);
    }
  });

  test('the maxima follow the narrow-band Rayleigh formulas from m0, Tz and the duration', () => {
    const { result } = run(tool.example);
    const s = Math.sqrt(result.response_m0);
    const N = 3 * 3600 / result.response_period_tz_s;
    expect(result.response_cycles).toBeCloseTo(N, 9);
    expect(result.most_probable_largest).toBeCloseTo(s * Math.sqrt(2 * Math.log(N)), 12);
    expect(result.expected_largest).toBeCloseTo(result.most_probable_largest + 0.5772156649015329 * result.response_m0 / result.most_probable_largest, 12);
    expect(result.response_period_tz_s).toBeCloseTo(2 * Math.PI * Math.sqrt(result.response_m0 / result.response_m2), 12);
  });

  test('a table that covers too little energy is refused with the share it covers, and nothing is extrapolated', () => {
    const narrow = call(tool.name, { ...pm, rao: flat([8, 12, 20], 1) });
    expect(narrow.isError).toBe(true);
    expect(narrow.content[0].text).toMatch(/covers periods 8 to 20 s, which hold \d+\.\d % of the spectrum energy; at least 95 % is needed/);
    expect(narrow.content[0].text).toMatch(/not extrapolated/);
  });

  test('the order of the table rows does not matter, and the share is stated in the assumptions', () => {
    const shuffled = { ...tool.example, rao: [...tool.example.rao].reverse() };
    expect(run(shuffled).result).toEqual(run(tool.example).result);
    expect(run(tool.example).assumptions.join(' ')).toMatch(/hold 99\.3 % of the spectrum energy.*raises the response variance by 0\.7 %/);
  });

  test('a longer exposure never gives a smaller expected largest response (review of #473)', () => {
    const tz = run(tool.example).result.response_period_tz_s;
    const expected = cycles => run({ ...tool.example, exposure_hours: cycles * tz / 3600 }).result.expected_largest;
    const values = [10.01, 11, 20, 100, 1000, 8000].map(expected);
    values.slice(1).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(values[i]));
    expect(call(tool.name, { ...tool.example, exposure_hours: 9 * tz / 3600 }).isError).toBe(true);
  });

  test('a roll table answers in degrees', () => {
    expect(run({ ...tool.example, rao_unit: 'deg/m' }).result.response_unit).toBe('deg');
  });

  test('the result says it is a screening estimate and approves nothing', () => {
    expect(run(tool.example).validity_range[0]).toMatch(/screening estimate.*approves no design/);
  });
});
