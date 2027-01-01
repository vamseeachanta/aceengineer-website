'use strict';

// Two- or three-parameter Weibull fit of significant wave height samples, and Hs at given probabilities of
// exceedance. Ported from worldenergydata.metocean.ndbc_analysis.mcp_tool, which wraps fit_weibull_hs
// (scipy.stats.weibull_min.fit) (issue #912, worldenergydata #2383).
//
// The engine's result is the end point of scipy's Nelder-Mead search (xtol 1e-4), not the exact maximum of the
// likelihood. This tool solves the likelihood equations to machine precision instead: for the golden cases its
// log-likelihood is higher than the engine's, and its parameters differ from the engine's by up to about 3e-5
// relative. The parity tolerance of 1e-4 relative is that search tolerance.

const { RefusedInput } = require('./common');
const { validate } = require('../validate');

const MIN_SAMPLES = 30;
const MAX_SAMPLES = 200000;
const MAX_PROBABILITIES = 100;
// The three-parameter search refits two parameters about 180 times: about 1 s at 20,000 samples, 11 s at 200,000.
const MAX_SAMPLES_THREE = 20000;
const SCIPY_URL = 'https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.weibull_min.html';
const ENGINE_URL = 'https://github.com/vamseeachanta/worldenergydata/blob/main/packages/worldenergydata-metocean/src/worldenergydata/metocean/ndbc_analysis.py';

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['hs_m', 'n_params'],
  properties: {
    hs_m: {
      type: 'array',
      minItems: MIN_SAMPLES,
      maxItems: MAX_SAMPLES,
      items: { type: 'number', exclusiveMinimum: 0, maximum: 100 },
      description: `significant wave height samples, each > 0, ${MIN_SAMPLES} to 200,000 values [m]`,
    },
    n_params: {
      type: 'integer',
      enum: [2, 3],
      description: '2: shape and scale, location fixed at 0 m; 3: shape, scale and location all fitted [-]',
    },
    exceedance_probabilities: {
      type: 'array',
      maxItems: MAX_PROBABILITIES,
      items: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 1 },
      description: 'optional probabilities of exceedance per sample, each strictly between 0 and 1 [-]',
    },
  },
};

// Maximum-likelihood Weibull fit with the location fixed at 0. Takes the positive finite samples
// validated by compute, either as given or shifted by a trial location below the minimum in fitThree.
// The shape k is the root of g(k) = sum(y^k ln y) / sum(y^k) - 1/k - mean(ln y), which rises with k;
// the scale is (mean y^k)^(1/k). Powers are taken relative to the largest sample to avoid overflow.
function fitTwo(y) {
  const n = y.length;
  const ly = y.map(Math.log);
  const lmax = ly.reduce((m, v) => (v > m ? v : m), -Infinity);
  const meanLog = ly.reduce((s, v) => s + v, 0) / n;
  const sums = k => {
    let s = 0;
    let sl = 0;
    let sll = 0;
    for (let i = 0; i < n; i += 1) {
      const t = Math.exp(k * (ly[i] - lmax));
      s += t;
      sl += t * ly[i];
      sll += t * ly[i] * ly[i];
    }
    return { s, sl, sll };
  };
  // g and its slope g'(k) = sum(y^k ln^2 y)/sum(y^k) - (sum(y^k ln y)/sum(y^k))^2 + 1/k^2 > 0.
  const g = k => {
    const { s, sl, sll } = sums(k);
    const m = sl / s;
    return { v: m - 1 / k - meanLog, d: sll / s - m * m + 1 / (k * k) };
  };
  // Newton steps kept inside a bracket that bisection narrows when a step leaves it.
  let lo = 1e-3;
  let hi = 1;
  while (g(lo).v > 0 && lo > 1e-12) lo /= 2;
  while (g(hi).v < 0 && hi < 1e6) hi *= 2;
  // No sign change below the cap: the root, if any, lies above it. Refuse rather than return the cap as a fit.
  if (g(hi).v < 0) {
    throw new RefusedInput(`hs_m: the fitted shape would exceed ${hi.toLocaleString('en-US')} (the samples are nearly `
      + 'equal), outside the range this fit resolves.');
  }
  let k = 0.5 * (lo + hi);
  for (let it = 0; it < 200; it += 1) {
    const { v, d } = g(k);
    if (v === 0) break;
    if (v < 0) lo = k; else hi = k;
    const step = v / d;
    // Converged: keep the point just evaluated, not the bracket midpoint.
    if (Math.abs(step) <= 4e-16 * k || hi - lo <= 4e-16 * k) break;
    const next = k - step;
    k = next > lo && next < hi ? next : 0.5 * (lo + hi);
  }
  const scale = Math.exp(lmax + Math.log(sums(k).s / n) / k);
  let ll = 0;
  for (let i = 0; i < n; i += 1) {
    const z = y[i] / scale;
    ll += Math.log(k / scale) + (k - 1) * Math.log(z) - z ** k;
  }
  return { shape: k, scale, ll };
}

// fitThree takes 30 to 20,000 nonconstant heights from compute, each in (0, 100] m.
// Three parameters: the profile log-likelihood over the location c < min(x), maximised on a grid of offsets
// min(x) - c spaced evenly in log from 10 times the sample range down to 1e-9 of it, then refined between the grid
// neighbours. When the shape is at or below 1 the likelihood has no interior maximum (it
// grows without bound as c approaches the smallest sample), so a maximum at the last grid point is refused.
function fitThree(x) {
  const xmin = x.reduce((m, v) => (v < m ? v : m), Infinity);
  const span = x.reduce((m, v) => (v > m ? v : m), -Infinity) - xmin;
  const profile = c => fitTwo(x.map(v => v - c)).ll;
  const N = 120;
  const at = j => xmin - span * 10 ** (1 - (10 * j) / N);
  let best = { j: 0, v: -Infinity };
  for (let j = 0; j <= N; j += 1) {
    const v = profile(at(j));
    if (v > best.v) best = { j, v };
  }
  // The derivative of the profile log-likelihood with respect to c (shape and scale at their profile values) is
  // positive below the maximum and negative above it: bisect it between the grid neighbours.
  const slope = c => {
    const y = x.map(v => v - c);
    const { shape: k, scale } = fitTwo(y);
    return y.reduce((s, v) => s - (k - 1) / v + (k / scale) * (v / scale) ** (k - 1), 0);
  };
  let lo = at(Math.max(0, best.j - 1));
  let hi = at(Math.min(N, best.j + 1));
  for (let it = 0; it < 200 && hi - lo > 4e-16 * Math.max(Math.abs(lo), Math.abs(hi), span); it += 1) {
    const mid = 0.5 * (lo + hi);
    if (slope(mid) > 0) lo = mid; else hi = mid;
  }
  const location = 0.5 * (lo + hi);
  const fit = fitTwo(x.map(v => v - location));
  // Only a finite slope pointing strictly into the grid supports an interior maximum.
  let atEdge = false;
  if (best.j === 0 || best.j === N) {
    const edgeSlope = slope(at(best.j));
    atEdge = !Number.isFinite(edgeSlope) || (best.j === 0 ? edgeSlope <= 0 : edgeSlope >= 0);
  }
  return { ...fit, location, atEdge };
}

// Require the same finite numbers for direct calls as for the server. The schema sets the height and
// probability bounds and allows 2 or 3 parameters. The smaller three-parameter sample limit applies below.
function compute(args) {
  const invalid = validate(inputSchema, args);
  if (invalid) throw new RefusedInput(invalid);
  const hs = args.hs_m;
  const probs = args.exceedance_probabilities ?? [];
  if (args.n_params === 3 && hs.length > MAX_SAMPLES_THREE) {
    throw new RefusedInput(`n_params 3 takes at most ${MAX_SAMPLES_THREE.toLocaleString('en-US')} samples (run time of the `
      + `location search), got ${hs.length.toLocaleString('en-US')}; use n_params 2 or fewer samples.`);
  }
  if (hs.every(v => v === hs[0])) {
    throw new RefusedInput(`hs_m: all samples are equal (${hs[0]} m); a Weibull shape has no finite fit to constant samples.`);
  }
  const fit = args.n_params === 2 ? { ...fitTwo(hs), location: 0 } : fitThree(hs);
  if (args.n_params === 3 && (fit.atEdge || fit.shape <= 1)) {
    throw new RefusedInput('n_params 3: the likelihood has no maximum with the location below the smallest sample '
      + `(fitted shape ${fit.shape.toPrecision(4)}); use n_params 2.`);
  }
  const n = hs.length;
  const warnings = [];
  const tail = probs.filter(p => p < 1 / n);
  if (tail.length) {
    warnings.push(`Probabilities below 1/n = ${Number((1 / n).toPrecision(3))} (${tail.join(', ')}) lie beyond the samples: `
      + 'their Hs is an extrapolation of the fitted tail.');
  }
  const hsAt = probs.map(p => ({ probability: p, hs_m: fit.location + fit.scale * (-Math.log(p)) ** (1 / fit.shape) }));
  return {
    result: {
      n_samples: n,
      n_params: args.n_params,
      weibull_shape: fit.shape,
      scale_m: fit.scale,
      location_m: fit.location,
      log_likelihood: fit.ll,
      hs_at_exceedance: hsAt,
    },
    method: 'Maximum-likelihood Weibull fit, F(h) = 1 - exp(-((h - location) / scale)^shape). Two parameters: location 0, '
      + 'shape from the likelihood equation sum(h^k ln h)/sum(h^k) - 1/k = mean(ln h), scale = (mean h^k)^(1/k). Three '
      + 'parameters: the profile likelihood is maximised over the location. Hs at exceedance probability p = location + '
      + 'scale (-ln p)^(1/shape).',
    references: [
      `Engine: worldenergydata.metocean.ndbc_analysis.fit_weibull_hs and mcp_tool, ${ENGINE_URL} (MIT)`,
      `Method: scipy.stats.weibull_min maximum-likelihood fit, ${SCIPY_URL} (BSD-3-Clause)`,
      'Data: caller-supplied samples; no data bundled.',
    ],
    assumptions: [
      'The samples are independent and come from one population (one site, one season or the whole year, as given).',
      'Probabilities are per sample: with 3-hourly samples, p = 0.001 is exceeded on average once in 1,000 sea states.',
    ],
    validity_range: [
      `${MIN_SAMPLES} to 200,000 samples, each > 0 m; at most 20,000 for three parameters. A request body is limited to 64 KiB, about 5,000 samples given to three decimals.`,
      'A fit to all samples, not a return-period analysis: for return values use extreme_wave_height on yearly maxima.',
      'Hourly or 3-hourly records are correlated, so the fit\'s effective sample size is smaller than n.',
    ],
    warnings,
  };
}

// The first 30 samples of the worldenergydata golden fixture metocean_weibull_hs.json.
const EXAMPLE = {
  hs_m: [0.926, 1.882, 0.229, 0.757, 2.771, 2.25, 1.234, 3.233, 1.519, 1.877, 1.301, 2.469, 1.544, 6.609, 1.563,
    0.219, 1.61, 1.666, 0.952, 1.076, 0.995, 2.47, 0.437, 2.242, 2.094, 1.753, 1.138, 0.366, 2.034, 1.581],
  n_params: 2,
  exceedance_probabilities: [0.5, 0.1, 0.01],
};

module.exports = {
  name: 'metocean_weibull_hs',
  title: 'Weibull fit of wave heights and Hs at an exceedance probability',
  description: 'Two- or three-parameter maximum-likelihood Weibull fit of significant wave height samples, and Hs at '
    + 'given probabilities of exceedance per sample. A fit to all samples, not a return-period analysis.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks: [],
  portedFrom: ['worldenergydata.metocean.ndbc_analysis.mcp_tool', 'worldenergydata.metocean.ndbc_analysis.fit_weibull_hs'],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/metocean-weibull-hs.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'worldenergydata golden fixture metocean_weibull_hs.json of issue 2383 (scipy.stats.weibull_min.fit, 200 samples '
        + 'drawn from Weibull(1.5, 2.0 m)): two parameters shape 1.4775, scale 1.8692 m; three parameters shape 1.2869, '
        + 'scale 1.6765 m, location 0.6300 m. Agreement within 3e-5 relative, the scipy search tolerance; the log-likelihood '
        + 'here is equal or higher.',
    },
    known_limits: [
      'Not a return-period analysis; samples are taken as independent.',
      'A probability below 1/n is an extrapolation of the fitted tail and is flagged.',
      'A three-parameter fit with no interior maximum (shape at or below 1) is refused, as is one of more than 20,000 samples (run time); the engine takes up to 200,000.',
      'Constant samples, and nearly equal samples whose fitted shape would exceed about 1e6, are refused.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'Weibull fit of wave heights', intro: 'fit a Weibull distribution to wave height samples' },
    page: {
      summary: 'Two- or three-parameter maximum-likelihood Weibull fit of significant wave height samples, with Hs at '
        + 'given probabilities of exceedance per sample.',
      basis: 'Maximum-likelihood fit (scipy.stats.weibull_min method), worldenergydata engine',
      example: 'Fit a two-parameter Weibull distribution to these 30 Hs samples and give Hs at 50, 10 and 1 % exceedance.',
    },
  },
};
