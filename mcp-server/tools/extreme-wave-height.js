'use strict';

// Port of digitalmodel.hydrodynamics.extreme_value: fit_gev and gev_return_level. fit_gev is the maximum-likelihood
// fit of scipy.stats.genextreme (SciPy 1.15.3), so this module follows SciPy's own path: the same starting point
// (_fitstart: shape +-0.5 by the sign of the skewness, location and scale from the first two moments), the same
// penalised negative log-likelihood and the same Nelder-Mead search (scipy.optimize.fmin, xtol = ftol = 1e-4,
// at most 600 evaluations per start), with numpy's pairwise summation. A Gumbel second start is a warning check only. The parity file states the tolerance.
const { RefusedInput } = require('./common');

const MIN_YEARS = 10;
const FATOL = 1e-4;
const MAX_RESTART_C = 1; // SciPy shape c = -xi; at and above 1 the GEV likelihood has no finite maximum.
const LOG_XMAX = 709.782712893384; // log(numpy.finfo(float).max)
const XMIN = 2.2250738585072014e-308; // numpy.finfo(float).tiny
// genextreme.stats(c, moments='mv') for the two starting shapes (SciPy 1.15.3).
const START_MOMENTS = { 0.5: [0.227546149094484, 0.8584073464102069], '-0.5': [1.5449077018110318, Infinity] };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['annual_maxima_m', 'return_periods_years'],
  properties: {
    annual_maxima_m: {
      type: 'array', minItems: MIN_YEARS, maxItems: 200,
      items: { type: 'number', exclusiveMinimum: 0, maximum: 40 },
      description: 'Largest Hs of each year [m]',
    },
    return_periods_years: {
      type: 'array', minItems: 1, maxItems: 10,
      items: { type: 'number', exclusiveMinimum: 1, maximum: 10000 },
      description: '[years]',
    },
  },
};

function crossCheck(args) {
  const data = args.annual_maxima_m;
  if (data.every(x => x === data[0])) return 'annual_maxima_m: the yearly maxima must vary. Give the measured or hindcast maximum of each year';
  return null;
}

// numpy's pairwise summation (add.reduce on a contiguous float64 array).
function pairwiseSum(a, start = 0, n = a.length) {
  if (n < 8) {
    let res = 0;
    for (let i = 0; i < n; i += 1) res += a[start + i];
    return res;
  }
  if (n <= 128) {
    const r = a.slice(start, start + 8);
    let i = 8;
    for (; i < n - (n % 8); i += 8) for (let j = 0; j < 8; j += 1) r[j] += a[start + i + j];
    let res = ((r[0] + r[1]) + (r[2] + r[3])) + ((r[4] + r[5]) + (r[6] + r[7]));
    for (; i < n; i += 1) res += a[start + i];
    return res;
  }
  let n2 = Math.floor(n / 2);
  n2 -= n2 % 8;
  return pairwiseSum(a, start, n2) + pairwiseSum(a, start + n2, n - n2);
}

const mean = a => pairwiseSum(a) / a.length;
function variance(a) {
  const m = mean(a);
  return pairwiseSum(a.map(x => (x - m) * (x - m))) / a.length;
}
function skewSign(a) {
  const m = mean(a);
  const m2 = mean(a.map(x => (x - m) ** 2));
  const m3 = mean(a.map(x => (x - m) ** 3));
  return m3 / m2 ** 1.5;
}

function support(c) {
  return [c < 0 ? 1 / Math.min(c, -XMIN) : -Infinity, c > 0 ? 1 / Math.max(c, XMIN) : Infinity];
}

// genextreme._logpdf for standardised x and SciPy's shape c (= -xi).
function logpdf(x, c) {
  const cx = c !== 0 ? c * x : 0;
  const logex2 = Math.log1p(-cx);
  const logpex2 = c !== 0 ? Math.log1p(-c * x) / c : -x;
  const pex2 = Math.exp(logpex2);
  if (cx === 1 || cx === -Infinity) return -Infinity;
  return -pex2 + logpex2 - logex2;
}

// rv_continuous._penalized_nnlf with theta = (c, loc, scale).
function penalisedNnlf([c, loc, scale], data) {
  if (!Number.isFinite(c) || !(scale > 0)) return Infinity;
  const [a, b] = support(c);
  const x = data.map(v => (v - loc) / scale);
  const inside = x.filter(v => a <= v && v <= b);
  let nBad = x.length - inside.length;
  const terms = inside.map(v => logpdf(v, c));
  const finite = terms.filter(Number.isFinite);
  nBad += terms.length - finite.length;
  return (-pairwiseSum(finite) + nBad * LOG_XMAX * 100) + x.length * Math.log(scale);
}

// rv_continuous._fitstart for genextreme.
function fitStart(data) {
  const c = skewSign(data) < 0 ? 0.5 : -0.5;
  const [mu, mu2] = START_MOMENTS[String(c)];
  const muhat = mean(data);
  const mu2hat = variance(data);
  let shat = Math.sqrt(mu2hat / mu2);
  let lhat = muhat - shat * mu;
  if (!Number.isFinite(lhat)) lhat = 0;
  if (!(Number.isFinite(shat) && shat > 0)) shat = 1;
  const [a, b] = support(c);
  const aHat = lhat + a * shat;
  const bHat = lhat + b * shat;
  const lo = Math.min(...data);
  const hi = Math.max(...data);
  if (aHat < lo && hi < bHat) return [c, lhat, shat];
  const margin = (hi - lo) * 0.1;
  if (a > -Infinity) return [c, (lo - a) - margin, 1];
  return [c, (hi - b) + margin, 1];
}

// scipy.optimize.fmin (Nelder-Mead, non-adaptive) with its defaults.
function fmin(f, x0, xatol = 1e-4, fatol = FATOL) {
  const N = x0.length;
  const maxfun = N * 200;
  const maxiter = N * 200;
  let calls = 0;
  const call = x => {
    if (calls >= maxfun) throw new Error('maxfun');
    calls += 1;
    return f(x);
  };
  let sim = [x0.slice()];
  for (let k = 0; k < N; k += 1) {
    const y = x0.slice();
    y[k] = y[k] !== 0 ? (1 + 0.05) * y[k] : 0.00025;
    sim.push(y);
  }
  let fsim = sim.map(() => Infinity);
  const sort = () => {
    const order = fsim.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0] || p[1] - q[1]).map(p => p[1]);
    sim = order.map(i => sim[i]);
    fsim = order.map(i => fsim[i]);
  };
  try {
    for (let k = 0; k <= N; k += 1) fsim[k] = call(sim[k]);
  } catch (e) {
    if (e.message !== 'maxfun') throw e;
  }
  sort();
  let iterations = 1;
  const comb = (s, u, t, v) => u.map((ui, j) => s * ui + t * v[j]);
  while (calls < maxfun && iterations < maxiter) {
    try {
      let dx = 0;
      let df = 0;
      for (let j = 1; j <= N; j += 1) {
        for (let k = 0; k < N; k += 1) dx = Math.max(dx, Math.abs(sim[j][k] - sim[0][k]));
        df = Math.max(df, Math.abs(fsim[0] - fsim[j]));
      }
      if (dx <= xatol && df <= fatol) return { params: sim[0], loss: fsim[0] };
      const xbar = sim[0].map((_, k) => {
        let s = 0;
        for (let j = 0; j < N; j += 1) s += sim[j][k];
        return s / N;
      });
      const last = sim[N];
      const xr = comb(2, xbar, -1, last);
      const fxr = call(xr);
      let shrink = false;
      if (fxr < fsim[0]) {
        const xe = comb(3, xbar, -2, last);
        const fxe = call(xe);
        if (fxe < fxr) [sim[N], fsim[N]] = [xe, fxe];
        else [sim[N], fsim[N]] = [xr, fxr];
      } else if (fxr < fsim[N - 1]) {
        [sim[N], fsim[N]] = [xr, fxr];
      } else if (fxr < fsim[N]) {
        const xc = comb(1.5, xbar, -0.5, last);
        const fxc = call(xc);
        if (fxc <= fxr) [sim[N], fsim[N]] = [xc, fxc];
        else shrink = true;
      } else {
        const xcc = comb(0.5, xbar, 0.5, last);
        const fxcc = call(xcc);
        if (fxcc < fsim[N]) [sim[N], fsim[N]] = [xcc, fxcc];
        else shrink = true;
      }
      if (shrink) {
        for (let j = 1; j <= N; j += 1) {
          sim[j] = sim[j].map((v, k) => sim[0][k] + 0.5 * (v - sim[0][k]));
          fsim[j] = call(sim[j]);
        }
      }
      iterations += 1;
    } catch (e) {
      if (e.message !== 'maxfun') throw e;
    } finally {
      sort();
    }
  }
  return null; // The evaluation or iteration budget ran out before convergence.
}

function gevCdf(x, c) {
  const [a, b] = support(c);
  if (x <= a) return 0;
  if (x >= b) return 1;
  const loglog = c !== 0 ? Math.log1p(-c * x) / c : -x;
  return Math.exp(-Math.exp(loglog));
}

// Express a finite binary64 number in units of 2^-1074, including subnormals.
// This keeps both the subtraction and product exact at the support boundary.
function binaryUnits(value) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, Math.abs(value));
  const bits = view.getBigUint64(0);
  const exponent = bits >> 52n;
  const hidden = 1n << 52n;
  const units = exponent === 0n ? bits : ((bits % hidden) + hidden) << (exponent - 1n);
  return value < 0 ? -units : units;
}

function fitError(fit, data) {
  if (!fit || !fit.params.every(Number.isFinite)) return 'the maximum-likelihood fit did not converge';
  const [c, loc, scale] = fit.params;
  // A scale of only a few ulps of the observations cannot resolve their spread.
  if (scale <= 8 * Number.EPSILON * Math.max(...data)) return 'the fitted scale collapsed to floating-point resolution';
  if (c !== 0) {
    const x = c > 0 ? Math.max(...data) : Math.min(...data);
    if (binaryUnits(c) * (binaryUnits(x) - binaryUnits(loc)) > (binaryUnits(scale) << 1074n)) {
      return 'the yearly maxima lie outside the support of the fitted GEV';
    }
  }
  return null;
}

function fitGev(data) {
  const loss = theta => penalisedNnlf(theta, data);
  const initial = fmin(loss, fitStart(data));
  const error = fitError(initial, data);
  if (error) throw new RefusedInput(`annual_maxima_m: ${error}. Check the yearly maxima`);

  // Second start at Gumbel moment estimates, as a check only: it never replaces the SciPy fit, because the GEV
  // likelihood has singular ridges (xi <= -1, or tied and near-tied smallest maxima with a large xi) that a
  // free search can follow to an arbitrarily higher likelihood. Below xi = -1 every record has such a ridge
  // (Hosking, Wallis and Wood 1985, p. 255), so a lower loss there says nothing about the SciPy fit.
  const beta = Math.sqrt(6 * variance(data)) / Math.PI;
  const retry = fmin(loss, [0, mean(data) - 0.5772156649015329 * beta, beta]);
  const higher = Boolean(retry && retry.params.every(Number.isFinite) && retry.params[0] < MAX_RESTART_C
    && retry.loss < initial.loss - FATOL);
  const [c, loc, scale] = initial.params;
  const sorted = data.slice().sort((p, q) => p - q);
  const n = sorted.length;
  let ks = 0;
  sorted.forEach((v, i) => {
    const F = gevCdf((v - loc) / scale, c);
    ks = Math.max(ks, (i + 1) / n - F, F - i / n);
  });
  return { loc, scale, xi: -c, n, ks, higher };
}

// gev_return_level: annual quantile with exceedance probability 1/T; exact Gumbel limit.
function returnLevel(fit, period) {
  const logY = Math.log(-Math.log1p(-1 / period));
  const level = fit.xi === 0 ? fit.loc - fit.scale * logY : fit.loc + fit.scale * Math.expm1(-fit.xi * logY) / fit.xi;
  if (!Number.isFinite(level)) throw new RefusedInput(`return_periods_years: the ${period}-year level is not finite for the fitted shape. Use a shorter return period`);
  if (level <= 0) throw new RefusedInput(`return_periods_years: the fitted lower tail gives a nonpositive ${period}-year height. Significant wave height must be positive for this screen`);
  return level;
}

const plain = value => String(Number(value.toPrecision(4)));

function compute(args) {
  const data = args.annual_maxima_m;
  const fit = fitGev(data);
  const levels = args.return_periods_years.map(t => ({ return_period_years: t, hs_m: returnLevel(fit, t) }));
  const warnings = [
    'No confidence interval: digitalmodel gev_return_level gives the fitted level only. Treat each level as a point estimate.',
  ];
  const far = args.return_periods_years.filter(t => t > 3 * fit.n);
  if (far.length) {
    warnings.push(`Return period ${far.map(plain).join(', ')} years is more than three times the ${fit.n}-year record: the level is an extrapolation of the fitted tail.`);
  }
  if (fit.n < 15) warnings.push(`Only ${fit.n} yearly maxima: maximum-likelihood GEV fits can be unstable below 15.`);
  if (fit.xi < -0.5) {
    warnings.push(`Fitted shape ξ = ${plain(fit.xi)} is below -0.5, where the maximum-likelihood estimate is not regular (Smith 1985). Treat the levels as unreliable.`);
  }
  if (fit.higher) {
    warnings.push('A second start from Gumbel moment estimates found a higher likelihood than this fit, at a shape above ξ = -1: the fit may be a local optimum, or the likelihood may have a near-singular spike at the smallest maxima. Treat the levels as unreliable.');
  }
  if (fit.xi < -1) {
    warnings.push(`Below ξ = -1 the GEV likelihood is unbounded as the upper endpoint approaches the largest maximum (Hosking, Wallis and Wood 1985): this fit is where SciPy's search stopped, not a maximum.`);
  }
  return {
    result: {
      gev_location_m: fit.loc,
      gev_scale_m: fit.scale,
      gev_shape_xi: fit.xi,
      years_of_record: fit.n,
      ks_statistic: fit.ks,
      return_levels: levels,
      confidence_interval: null,
    },
    method: 'Generalised extreme value distribution fitted by maximum likelihood to one maximum per year (scipy.stats.genextreme.fit, '
      + 'Nelder-Mead; a second start from Gumbel moment estimates only adds a warning). Return level for T years, the annual quantile with exceedance probability 1/T: '
      + 'z_T = μ + σ ((-ln(1 - 1/T))^(-ξ) - 1) / ξ, and z_T = μ - σ ln(-ln(1 - 1/T)) in the Gumbel limit ξ = 0. '
      + 'ξ > 0 is a heavy upper tail. ks_statistic is the Kolmogorov-Smirnov distance to the fitted CDF: descriptive, not a significance test.',
    references: ['Gilleland and Katz (2016), extRemes 2.0, Journal of Statistical Software 72(8), Section 2, Equations (2) to (4)'],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: '36b86b68f9e799ffa2854a6c9a841f791c1ef7b3',
      section: 'hydrodynamics.extreme_value.fit_gev and gev_return_level',
      note: 'Annual-maxima GEV fit and return level. No design code is cited. It does not qualify the design conditions of a site.',
    }],
    assumptions: [
      'The yearly maxima are independent, stationary and from comparable years: one value per calendar or storm year from the same source and the same averaging.',
      'The fit and the level are in the unit of the data. The tool reads metres of significant wave height; any other quantity in its own unit gives a level in that unit.',
    ],
    validity_range: [
      'Screening estimate. It approves no design. No confidence interval, no joint Hs-Tp contour and no directional or seasonal split.',
      `Tool limits are ${MIN_YEARS} to 200 yearly maxima, each above 0 and at most 40 m, and 1 to 10 return periods above 1 and at most 10000 years.`,
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'annual_maxima_m', unit: 'm', low: 0.5, high: 25, value: args => args.annual_maxima_m,
    basis: 'yearly maximum significant wave heights run from about a metre in sheltered water to about 20 m in the worst ocean storms',
    hint: 'A height in feet must be multiplied by 0.3048.',
  },
];

module.exports = {
  name: 'extreme_wave_height',
  title: 'Extreme wave height from yearly maxima',
  description: 'GEV fit to yearly maxima of Hs (m); return levels (m). At least 10 years. No confidence interval.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: [
    'digitalmodel.hydrodynamics.extreme_value.fit_gev',
    'digitalmodel.hydrodynamics.extreme_value.gev_return_level',
  ],
  source: 'mcp-server/tools/extreme-wave-height.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The return levels of the golden reference case, worked again in this batch from the fitted parameters '
        + '(location 6.811 m, scale 0.842 m, shape 0.0854): z_T = mu + sigma / xi x ((-ln(1 - 1/T))^(-xi) - 1) gives 8.899, '
        + '10.708 and 11.553 m at 10, 50 and 100 years, the tool values. The fit itself is digitalmodel '
        + 'hydrodynamics.extreme_value.fit_gev with SciPy, checked by parity only. No published worked example is pinned.',
    },
    known_limits: [
      'A point estimate with no confidence interval; with a short record the uncertainty of a long return level is large and is not reported.',
      'A return period much longer than the record is an extrapolation of the fitted tail, and the shape parameter drives it.',
      'Yearly maxima only: no joint Hs-Tp contour, no directional or seasonal split, and no check that the years are independent and alike.',
    ],
  },
  // Invented yearly maxima, not from a real site.
  example: {
    annual_maxima_m: [6.2, 7.1, 5.8, 8.4, 6.9, 7.7, 6.5, 9.3, 7.0, 6.1, 8.0, 7.4, 6.8, 10.2, 7.2],
    return_periods_years: [10, 50, 100],
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: {
      text: 'extreme wave height',
      intro: 'estimate return-period wave heights from yearly maxima',
    },
    page: {
      summary:
        'Fits a generalised extreme value distribution by maximum likelihood to at least 10 yearly maxima of significant wave height and gives '
        + 'the return level for up to 10 return periods, with the fitted parameters and a Kolmogorov-Smirnov distance. No confidence interval. '
        + 'Warns when a return period is more than three times the record. Screening only.',
      basis: 'Annual-maxima GEV (Gilleland and Katz 2016) as implemented by digitalmodel with SciPy',
      example:
        'Fifteen yearly maxima of significant wave height are 6.2, 7.1, 5.8, 8.4, 6.9, 7.7, 6.5, 9.3, 7.0, 6.1, 8.0, 7.4, 6.8, 10.2 and 7.2 m, '
        + 'all invented. What are the 10, 50 and 100 year wave heights?',
    },
  },
};
