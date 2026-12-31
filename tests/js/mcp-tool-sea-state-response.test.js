/**
 * sea_state_response: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { RefusedInput } = require('../../mcp-server/tools/common');

describe('sea_state_response', () => {
  const tool = TOOLS.find(t => t.name === 'sea_state_response');
  const { call } = server();
  const run = args => call(tool.name, args).structuredContent;
  const flat = (periods, amplitude) => periods.map(p => ({ period_s: p, amplitude }));
  const pm = { hs_m: 3, tp_s: 10, spectrum: 'pierson_moskowitz', rao_unit: 'm/m', exposure_hours: 3 };

  test('cites the C205 section that holds the PM and JONSWAP spectra (3.5.5, not 3.5.1 and 3.5.2)', () => {
    const [c205] = run(tool.example).method.references;
    expect(c205).toMatch(/^DNV-RP-C205 \(October 2010\), section 3\.5\.5: The Pierson-Moskowitz and JONSWAP spectra/);
    expect(c205).not.toMatch(/\b3\.5\.[12]\b|sections/);
  });

  test('direct calls refuse missing and malformed fields, including either missing RAO column', () => {
    const bad = [true, false, null, NaN, Infinity, -Infinity, '', '3', 'bad', '4+1j', 'PT3H',
      '2026-12-30T03:00Z', new Date(0), { mask: true }, { real: 1, imag: 2 }];
    for (const field of Object.keys(tool.example)) {
      const { [field]: omitted, ...partial } = tool.example;
      expect(() => tool.compute(partial)).toThrow(RefusedInput);
      for (const value of bad) {
        expect(() => tool.compute({ ...tool.example, [field]: value })).toThrow(RefusedInput);
      }
    }
    for (const field of ['period_s', 'amplitude']) {
      const missing = tool.example.rao.map(({ [field]: omitted, ...row }) => row);
      expect(() => tool.compute({ ...tool.example, rao: missing })).toThrow(RefusedInput);
      for (const value of bad) {
        const rao = tool.example.rao.map((row, i) => i === 1 ? { ...row, [field]: value } : row);
        expect(() => tool.compute({ ...tool.example, rao })).toThrow(RefusedInput);
      }
    }
  });

  test('tools/call reads plain number text as the number (coerce.js) and refuses every other text', () => {
    const asText = { ...tool.example, hs_m: ' 3e0 ', tp_s: String(tool.example.tp_s),
      rao: tool.example.rao.map(r => ({ period_s: String(r.period_s), amplitude: String(r.amplitude) })) };
    const numeric = { ...tool.example, hs_m: 3 };
    expect(run(asText).result).toEqual(run(numeric).result);
    for (const value of ['3,0', '3 m', 'NaN', '', '2026-12-30', '03:00', '4+1j']) {
      expect(call(tool.name, { ...tool.example, hs_m: value }).isError).toBe(true);
      const rao = tool.example.rao.map((row, i) => i === 1 ? { ...row, amplitude: value } : row);
      expect(call(tool.name, { ...tool.example, rao }).isError).toBe(true);
    }
  });

  test('the bandwidth does not depend on the RAO scale, down to amplitudes of 1e-100 (#907 item 3)', () => {
    const base = run(tool.example).result.bandwidth_epsilon;
    for (const scale of [1e-100, 1e-50, 1e3 / Math.max(...tool.example.rao.map(r => r.amplitude))]) {
      const rao = tool.example.rao.map(r => ({ ...r, amplitude: r.amplitude * scale }));
      expect(run({ ...tool.example, rao }).result.bandwidth_epsilon).toBeCloseTo(base, 12);
    }
  });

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

  // sqrt(2 ln N) and its Euler-gamma correction are large-N forms. For N independent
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

  test('the published JONSWAP example at 0.1 h is too short for the large-sample formulas', () => {
    const { rms, response_period_tz_s } = run(tool.example).result;
    const exact = finiteSample(rms, 360 / response_period_tz_s);
    expect(exact.mode).toBeCloseTo(1.099005, 6);
    expect(exact.mean).toBeCloseTo(1.151257, 6);
    const out = call(tool.name, { ...tool.example, exposure_hours: 0.1 });
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toMatch(/35 complete response cycles.*at least 152.*within 1 %/);
  });

  test('the 152-cycle minimum is sufficient even though some shorter exposures meet the target', () => {
    const { result, method, validity_range } = run(tool.example);
    const tz = result.response_period_tz_s;
    for (const cycles of [9, 20, 33, 151.96]) {
      const out = call(tool.name, { ...tool.example, exposure_hours: cycles * tz / 3600 });
      expect(out.isError).toBe(true);
      expect(out.content[0].text).toMatch(/at least 152 response cycles/);
    }
    for (const text of [method.description, validity_range.join(' '), tool.evidence.known_limits.join(' ')]) {
      expect(text).toMatch(/152 response cycles.*sufficient.*within 1 %.*finite-sample Rayleigh/);
    }
  });

  test('from 152 cycles both maxima increase and stay within 1 % of the finite-sample Rayleigh values', () => {
    const tz = run(tool.example).result.response_period_tz_s;
    expect(call(tool.name, { ...tool.example, exposure_hours: 151 * tz / 3600 }).isError).toBe(true);
    let previousMode = 0, previousMean = 0;
    for (const cycles of [152, 153, 1000, 8000]) {
      const { result } = run({ ...tool.example, exposure_hours: cycles * tz / 3600 });
      const exact = finiteSample(result.rms, result.response_cycles);
      expect(result.most_probable_largest).toBeGreaterThan(previousMode);
      expect(result.expected_largest).toBeGreaterThan(previousMean);
      expect(Math.abs(result.most_probable_largest / exact.mode - 1)).toBeLessThan(0.01);
      expect(Math.abs(result.expected_largest / exact.mean - 1)).toBeLessThan(0.01);
      previousMode = result.most_probable_largest;
      previousMean = result.expected_largest;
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
