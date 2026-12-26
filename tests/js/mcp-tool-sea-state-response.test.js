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

  test('the share of the energy equals the share digitalmodel computes in every parity case', () => {
    // The parity file records the share from the two spectral_moment calls of
    // WaveSpectra._check_band_coverage (scripts/mcp-parity/adapters/sea_state_response.py).
    const parity = require('../parity/mcp-parity/sea_state_response.json');
    const jonswap = parity.cases.filter(c => c.arguments.spectrum === 'jonswap');
    expect(jonswap.length).toBeGreaterThan(0);
    for (const c of parity.cases) {
      const expected = c.expected.spectrum_share_covered;
      expect(typeof expected).toBe('number');
      expect(Math.abs(run(c.arguments).result.spectrum_share_covered - expected)).toBeLessThanOrEqual(1e-9 * expected);
    }
  });

  test('the JONSWAP share agrees with a Simpson integral of the DNV-RP-C205 shape written here', () => {
    // S(w) ~ w^-5 exp(-1.25 (wp/w)^4) gamma^exp(-(w - wp)^2 / (2 sigma^2 wp^2)), sigma 0.07 / 0.09.
    const simpson = (f, a, b, n = 200000) => {
      const h = (b - a) / n;
      let s = f(a) + f(b);
      for (let i = 1; i < n; i += 1) s += (i % 2 ? 4 : 2) * f(a + i * h);
      return s * h / 3;
    };
    const tp = 10;
    const wp = 2 * Math.PI / tp;
    const shape = gamma => w => {
      if (!(w > 0)) return 0;
      const sigma = w <= wp ? 0.07 : 0.09;
      return w ** -5 * Math.exp(-1.25 * (wp / w) ** 4) * gamma ** Math.exp(-((w - wp) ** 2) / (2 * sigma ** 2 * wp ** 2));
    };
    for (const [lo, hi] of [[3, 40], [4, 25]]) {
      const S = shape(3.3);
      const expected = simpson(S, 2 * Math.PI / hi, 2 * Math.PI / lo) / simpson(S, 0, 50 * wp);
      const share = run({ ...pm, spectrum: 'jonswap', gamma: 3.3, rao: flat([lo, 10, hi], 1) }).result.spectrum_share_covered;
      expect(share).toBeCloseTo(expected, 4);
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
