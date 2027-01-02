/**
 * metocean_weibull_hs: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Engine values are those of worldenergydata tests/fixtures/mcp/metocean_weibull_hs.json (scipy.stats.weibull_min.fit),
 * not the tool's. The samples are read from the golden file, which holds the same 200 values.
 */
const { server, golden } = require('./mcp-tools/_helpers');
const { ulp } = require('../../mcp-server/numeric');
const tool = require('../../mcp-server/tools/metocean-weibull-hs');

const call = args => server().call('metocean_weibull_hs', args);
const result = args => call(args).structuredContent.result;
const goldenCase = label => golden.cases.find(c => c.tool === 'metocean_weibull_hs' && c.label.includes(label));
const two = goldenCase('two_parameter_200_samples').arguments;
const three = goldenCase('three_parameter_shifted').arguments;

const loglik = (x, k, s, c) => x.reduce((sum, v) => sum + Math.log(k / s) + (k - 1) * Math.log((v - c) / s) - ((v - c) / s) ** k, 0);
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

describe('metocean_weibull_hs', () => {
  // worldenergydata engine output (scipy Nelder-Mead, xtol 1e-4).
  const ENGINE = {
    2: { shape: 1.4775047917774886, scale_m: 1.8691820596250035, location_m: 0,
      hs: [1.4585442481757782, 3.2870419855660886, 5.2546935877716505, 6.913992612593193] },
    3: { shape: 1.2869177002114196, scale_m: 1.6765298717047394, location_m: 0.6300466710949086,
      hs: [1.8910744279816265, 6.122756603313941] },
  };

  test.each([[2, two], [3, three]])('%s parameters: within 1e-4 of the worldenergydata engine', (n, args) => {
    const r = result(args);
    const e = ENGINE[n];
    expect(rel(r.weibull_shape, e.shape)).toBeLessThan(1e-4);
    expect(rel(r.scale_m, e.scale_m)).toBeLessThan(1e-4);
    if (n === 3) expect(rel(r.location_m, e.location_m)).toBeLessThan(1e-4);
    else expect(r.location_m).toBe(0);
    r.hs_at_exceedance.forEach((h, i) => expect(rel(h.hs_m, e.hs[i])).toBeLessThan(1e-4));
  });

  test.each([[2, two], [3, three]])('%s parameters: log-likelihood at least that of the engine fit', (n, args) => {
    const r = result(args);
    const e = ENGINE[n];
    expect(r.log_likelihood).toBeCloseTo(loglik(args.hs_m, r.weibull_shape, r.scale_m, r.location_m), 9);
    expect(r.log_likelihood).toBeGreaterThanOrEqual(loglik(args.hs_m, e.shape, e.scale_m, e.location_m));
  });

  test('a probability below 1/n is flagged as an extrapolation', () => {
    const w = call(two).structuredContent.warnings;
    expect(w).toHaveLength(1);
    expect(w[0]).toMatch(/below 1\/n = 0\.005 \(0\.001\)/);
    expect(call(three).structuredContent.warnings).toEqual([]);
  });

  test('a three-parameter fit with no interior maximum is refused', () => {
    // Shape well below 1: the likelihood grows without bound as the location nears the smallest sample.
    const hs = Array.from({ length: 40 }, (_, i) => 0.5 + 3 * (i / 40) ** 6);
    const r = call({ hs_m: hs, n_params: 3 });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/no maximum with the location below the smallest sample/);
    expect(call({ hs_m: hs, n_params: 2 }).isError).toBe(false);
  });
});

describe('metocean_weibull_hs fit boundaries', () => {
  test('positive infinity at the far grid end cannot establish an interior maximum', () => {
    // The far-end slope is negative. With the largest height first, the scaled sum overflows to +Infinity.
    const heights = [1.05, ...Array(28).fill(1), 0.8];
    for (const scale of [1, 1e-306]) {
      const r = call({ hs_m: heights.map(h => h * scale), n_params: 3 });
      expect(r.isError).toBe(true);
      expect(r.content[0].text).toMatch(/no maximum with the location below the smallest sample/);
    }
  });

  test.each([30, 31])('a NaN slope at the far grid end is refused for %i samples', n => {
    // At this scale the slope terms overflow and their sum is NaN, even though the fit values are finite.
    const low = 1e-300;
    const high = low + 1e9 * ulp(low);
    const hs = [...Array(n - 1).fill(high), low];
    const r = call({ hs_m: hs, n_params: 3 });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/no maximum with the location below the smallest sample/);
  });

  test('constant samples are refused: the shape equation has no finite root', () => {
    for (const n of [2, 3]) {
      const r = call({ hs_m: Array(30).fill(1), n_params: n });
      expect(r.isError).toBe(true);
      expect(r.content[0].text).toMatch(/hs_m: all samples are equal/);
    }
  });

  test('a shape root above the bracket cap is refused, not clipped', () => {
    // With a step of 1e-7 m the likelihood root lies above the search cap of 2^20.
    const hs = Array.from({ length: 30 }, (_, i) => 1 + 1e-7 * i);
    const r = call({ hs_m: hs, n_params: 2 });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/hs_m: the fitted shape would exceed/);
  });

  test('an interior three-parameter maximum next to the first grid point is returned', () => {
    // The case on #928: the coarse-grid best is index 0, but the refined maximum is interior,
    // location 1.048228 m and shape 73.018854.
    const hs = Array.from({ length: 100 }, (_, i) => 0.5 + 2 * (-Math.log(1 - (i + 0.5) / 100)) ** 0.01);
    const out = call({ hs_m: hs, n_params: 3 });
    expect(out.isError).toBeFalsy();
    const r = out.structuredContent.result;
    expect(r.location_m).toBeCloseTo(1.048228, 5);
    expect(r.weibull_shape).toBeCloseTo(73.018854, 3);
    expect(r.location_m).toBeLessThan(Math.min(...hs));
  });
});

describe('metocean_weibull_hs input validation', () => {
  test('direct calls and the server refuse invalid numbers in every input', () => {
    // JSON clients can send masked entries as null and dates, durations and complex values as text or objects.
    for (const v of [NaN, Infinity, true, false, null, new Date(0), 'P1D', '1+2j', { real: 1 }, '2 m', '']) {
      for (const [field, value] of [
        ['hs_m', [v, ...tool.example.hs_m.slice(1)]],
        ['n_params', v],
        ['exceedance_probabilities', [v]],
      ]) {
        const args = { ...tool.example, [field]: value };
        expect(() => tool.compute(args)).toThrow(field);
        const r = call(args);
        expect(r.isError).toBe(true);
        expect(r.content[0].text).toContain(field);
      }
    }
  });

  test('direct calls name missing fields and refuse all-null samples', () => {
    expect(() => tool.compute({ n_params: 2 })).toThrow(/hs_m: field required/);
    expect(() => tool.compute({ hs_m: tool.example.hs_m })).toThrow(/n_params: field required/);
    expect(() => tool.compute({ hs_m: Array(30).fill(null), n_params: 2 })).toThrow(/hs_m\.0/);
  });
});

describe('metocean_weibull_hs sample limits', () => {
  // The server refuses a request body over 64 KiB (about 3,000 to 5,000 samples), so the module is called directly.
  const many = n => Array.from({ length: n }, (_, i) => 0.5 + 2 * (-Math.log(1 - (i + 0.5) / n)) ** (1 / 1.5));

  test('three parameters refuse more than 20,000 samples', () => {
    expect(() => tool.compute({ hs_m: many(20001), n_params: 3 })).toThrow(/at most 20,000 samples/);
  });

  test('two parameters take 200,000 samples and recover shape 1.5, scale 2 m', () => {
    const r = tool.compute({ hs_m: many(200000).map(h => h - 0.5), n_params: 2 }).result;
    expect(r.n_samples).toBe(200000);
    expect(Math.abs(r.weibull_shape - 1.5)).toBeLessThan(0.01);
    expect(Math.abs(r.scale_m - 2)).toBeLessThan(0.01);
  });
});

describe('metocean_weibull_hs counterexample to the engine', () => {
  // scipy.stats.weibull_min.fit (the worldenergydata engine, scipy 1.18.1) on the first 60 samples of the
  // three_parameter_shifted fixture gives shape 1.3290258491221878, location 0.8476606563935236 m and scale
  // 1.546066785840428 m: the location lies above the smallest sample, 0.668 m, where that fit's density is zero.
  // This tool keeps the location below every sample.
  test('the three-parameter location stays below the smallest sample', () => {
    const hs = three.hs_m.slice(0, 60);
    const xmin = Math.min(...hs);
    expect(xmin).toBe(0.668);
    const r = result({ hs_m: hs, n_params: 3 });
    expect(r.location_m).toBeLessThan(xmin);
    expect(Number.isFinite(r.log_likelihood)).toBe(true);
    expect(0.8476606563935236).toBeGreaterThan(xmin);
  });
});
