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
    const values = [33.01, 34, 50, 100, 1000, 8000].map(expected);
    values.slice(1).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(values[i]));
    expect(call(tool.name, { ...tool.example, exposure_hours: 9 * tz / 3600 }).isError).toBe(true);
  });

  // Review of #658, round 3: sqrt(2 ln N) and its Euler-gamma correction are large-N forms. For N independent
  // Rayleigh peaks the largest has F_N(x) = (1 - exp(-x^2 / 2 sigma^2))^N; its mode and mean are computed here
  // without the tool (golden-section search on the log density, Simpson on the survival function).
  const finiteSample = (sigma, N) => {
    const logDensity = x => Math.log(N) + (N - 1) * Math.log1p(-Math.exp(-x * x / 2)) + Math.log(x) - x * x / 2;
    let a = 0.5, b = 10;
    for (let i = 0; i < 200; i += 1) {
      const c = b - (b - a) / 1.618033988749895, d = a + (b - a) / 1.618033988749895;
      if (logDensity(c) > logDensity(d)) b = d; else a = c;
    }
    const survival = x => -Math.expm1(N * Math.log1p(-Math.exp(-x * x / 2)));
    const n = 200000, top = 20, h = top / n;
    let s = survival(0) + survival(top);
    for (let i = 1; i < n; i += 1) s += (i % 2 ? 4 : 2) * survival(i * h);
    return { mode: sigma * (a + b) / 2, mean: sigma * s * h / 3 };
  };

  test('an exposure of 20 cycles is refused: the large-N maxima would be 2.6 % low (review of #658, round 3)', () => {
    const exposure_hours = 0.05666369590260013; // 20 cycles of the example's Tz of 10.199465 s
    const out = call(tool.name, { ...tool.example, exposure_hours });
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toMatch(/holds 20 response cycles of 10\.2 s; .*needs at least 33/);
    const exact = finiteSample(0.40373428070813777, 20);
    expect(exact.mode).toBeCloseTo(1.014978, 5); // the second reader's finite-sample values
    expect(exact.mean).toBeCloseTo(1.067574, 5);
  });

  test('from 33 cycles both maxima are within 2 % of the finite-sample Rayleigh values', () => {
    const tz = run(tool.example).result.response_period_tz_s;
    expect(call(tool.name, { ...tool.example, exposure_hours: 32.9 * tz / 3600 }).isError).toBe(true);
    for (const cycles of [33, 50, 100, 1000, 8000]) {
      const { result } = run({ ...tool.example, exposure_hours: cycles * tz / 3600 });
      const exact = finiteSample(result.rms, result.response_cycles);
      expect(Math.abs(result.most_probable_largest / exact.mode - 1)).toBeLessThan(0.02);
      expect(Math.abs(result.expected_largest / exact.mean - 1)).toBeLessThan(0.02);
    }
  });

  // Review of #658: the trapezoid rule on the union grid overestimated a narrow resonance (m0 0.01677 m2, 12.9 % high).
  test('a narrow resonance is integrated exactly (digitalmodel test_narrow_resonance_is_kept_for_any_band)', () => {
    const args = { hs_m: 4, tp_s: 10, spectrum: 'pierson_moskowitz', rao_unit: 'm/m', exposure_hours: 3,
      rao: [0.2, 0.59, 0.6, 0.61, 6].map((w, i) => ({ period_s: 2 * Math.PI / w, amplitude: i === 2 ? 1 : 0 })) };
    const { result } = run(args);
    // Only 0.59 to 0.61 rad/s responds, where the band holds S = scale * S_PM(w). The RAO is a hat of height 1,
    // so m0 = scale * integral of hat(w)^2 S_PM(w) dw; Simpson with 20,000 steps on each side of the peak.
    const wp = 2 * Math.PI / 10;
    const spm = w => 5 / 16 * 4 ** 2 * wp ** 4 / w ** 5 * Math.exp(-1.25 * (wp / w) ** 4);
    const simpson = (f, a, b, n = 20000) => {
      const h = (b - a) / n;
      let s = f(a) + f(b);
      for (let i = 1; i < n; i += 1) s += (i % 2 ? 4 : 2) * f(a + i * h);
      return s * h / 3;
    };
    const lo = 0.2, hi = 6;
    const bandM0 = simpson(spm, lo, 0.59, 200000) + simpson(spm, 0.59, 0.61) + simpson(spm, 0.61, hi, 200000);
    const scale = 4 ** 2 / 16 / bandM0; // Hs = 4 m
    const hat = w => (w <= 0.6 ? (w - 0.59) / 0.01 : (0.61 - w) / 0.01);
    const m0 = scale * (simpson(w => hat(w) ** 2 * spm(w), 0.59, 0.6) + simpson(w => hat(w) ** 2 * spm(w), 0.6, 0.61));
    expect(result.response_m0).toBeCloseTo(0.01485331, 7);
    expect(Math.abs(result.response_m0 / m0 - 1)).toBeLessThan(2e-3);
    expect(result.significant_amplitude).toBeCloseTo(0.2438, 3);
    expect(result.expected_largest).toBeCloseTo(0.472892, 5);
  });

  test('m2 and m4 are exact too, so a broad-banded response above 0.6 is warned', () => {
    const periods = [3, 7, 9, 9.5, 9.8, 9.9, 10, 10.1, 10.2, 10.5, 11, 14, 40];
    const amps = [1.18, 0.1, 0.3, 0.5, 1, 2, 5, 2, 1, 0.5, 0.3, 0.1, 0];
    const args = { hs_m: 3, tp_s: 10, spectrum: 'jonswap', gamma: 3.3, rao_unit: 'deg/m', exposure_hours: 3,
      rao: periods.map((p, i) => ({ period_s: p, amplitude: amps[i] })) };
    const out = run(args);
    expect(out.result.bandwidth_epsilon).toBeCloseTo(0.603071, 5);
    expect(out.warnings.join(' ')).toMatch(/broad-banded \(bandwidth 0\.6031\)/);
  });

  test('a roll table answers in degrees', () => {
    expect(run({ ...tool.example, rao_unit: 'deg/m' }).result.response_unit).toBe('deg');
  });

  test('the result says it is a screening estimate and approves nothing', () => {
    expect(run(tool.example).validity_range[0]).toMatch(/screening estimate.*approves no design/);
  });
});
