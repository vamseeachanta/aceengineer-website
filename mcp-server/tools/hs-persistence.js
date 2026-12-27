'use strict';

// Assumed workbook variant of the Kuwashima and Hogben persistence model, without a time series.
// Port of digitalmodel.weather_window.persistence.hs_persistence (#7835, #7879).
const { RefusedInput } = require('./common');

const DEFAULT_X = [0.5, 1, 1.5];

// Lanczos approximation (g = 7, 9 terms) of the gamma function for z >= 0.5; relative error of the order of 1e-15,
// against Python math.gamma used by digitalmodel. Arguments here are 1 + 1/k and 1 + 1/alpha, always above 1.
const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
function gamma(z) {
  const w = z - 1;
  let s = LANCZOS[0];
  for (let i = 1; i < LANCZOS.length; i += 1) s += LANCZOS[i] / (w + i);
  const t = w + 7.5;
  // t^(w + 0.5) e^(-t) in log form, so the result overflows to Infinity only where the gamma value does.
  return Math.sqrt(2 * Math.PI) * Math.exp((w + 0.5) * Math.log(t) - t) * s;
}

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['k', 'lam_m', 'h_t_m'],
  properties: {
    k: { type: 'number', minimum: 0.5, maximum: 10, description: 'Weibull shape of Hs [-]' },
    lam_m: { type: 'number', exclusiveMinimum: 0, maximum: 30, description: 'Weibull scale of Hs [m]' },
    h_t_m: { type: 'number', exclusiveMinimum: 0, maximum: 30, description: 'Hs working limit [m]' },
    x: {
      type: 'array',
      minItems: 1,
      maxItems: 50,
      items: { type: 'number', minimum: 0, maximum: 100 },
      description: 'Calm duration over its mean, list [-]',
    },
  },
};

// The schema covers every input; there is no relation between inputs to check.
const crossCheck = () => null;

function compute(a) {
  const { k, lam_m: lam, h_t_m: ht } = a;
  const xs = a.x ?? DEFAULT_X;
  // weibull_cdf and _open_p.
  const z = (ht / lam) ** k;
  const p = -Math.expm1(-z);
  if (!(p > 0 && p < 1)) {
    throw new RefusedInput(`h_t_m: P_below = F(h_t) is ${p}; the persistence model is singular at 0 and 1. `
      + 'Choose a working limit inside the Hs distribution');
  }
  // kh_coefficients and kh_mean_calm_duration_from_p (hours / 24).
  const c = gamma(1 + 1 / k) ** k;
  const aH = 35 / Math.sqrt(c);
  const beta = 0.6 * c ** 0.287;
  // Recovering Q or z from rounded P loses the storm tail near P = 1.
  const q = Math.exp(-z);
  const storm = aH * z ** -beta / 24;
  const tau = (p / q) * storm;
  const warnings = [
    'The assumed workbook variant uses C for A and beta. EquiMar Appendix B.1 uses k for A and beta at zero location. '
      + 'Mean calm and storm durations can differ substantially.',
  ];
  if (Math.abs((1 - p) - q) > 0.01 * q) {
    warnings.push('P_below is near the singular limit of 1. Subtracting it from 1 gives a storm probability off by more than 1%. '
      + 'Durations use the direct Weibull tail. Treat the calm duration as an extrapolation.');
  }
  // kh_duration_shapes and kh_calm_duration_cdf.
  const hBar = lam * gamma(1 + 1 / k);
  const alphaL = 0.267 * k * (ht / hBar) ** -0.4;
  // kh_duration_shapes also forms the storm-side constant C_g = Gamma(1 + 1/alpha_g)^alpha_g; digitalmodel raises an
  // overflow there for a working limit far below the mean Hs, so the tool refuses the same inputs.
  const alphaG = 0.267 * k * (ht / hBar) ** 0.4;
  if (!Number.isFinite(gamma(1 + 1 / alphaG))) {
    throw new RefusedInput(`h_t_m: the working limit is too far below the mean Hs ${hBar.toPrecision(4)} m for the `
      + 'storm-duration shape; raise h_t_m');
  }
  const cL = gamma(1 + 1 / alphaL) ** alphaL;
  const cdf = xs.map(x => -Math.expm1(-cL * x ** alphaL));
  const result = {
    P_below: p,
    tau_calm_mean_days: tau,
    tau_storm_mean_days: storm,
    x: xs.map(Number),
    calm_duration_cdf: cdf,
  };
  if (![p, tau, result.tau_storm_mean_days, ...cdf].every(Number.isFinite)) {
    throw new RefusedInput('The durations fall outside the numeric range of this method');
  }
  return {
    result,
    method: 'For z = (h_t/lam)^k, P_below = 1 - exp(-z) and Q = exp(-z). The assumed workbook variant uses '
      + 'C = Gamma(1 + 1/k)^k, A = 35/sqrt(C) hours and beta = 0.6 C^0.287. '
      + 'Mean storm duration tau_g = A z^(-beta)/24 days and mean calm duration tau_l = (P_below/Q) tau_g. '
      + 'For calm spells, alpha_l = 0.267 k (h_t/h_bar)^(-0.4) with h_bar = lam Gamma(1 + 1/k), '
      + 'C_l = Gamma(1 + 1/alpha_l)^alpha_l and P(tau < x tau_l) = 1 - exp(-C_l x^alpha_l).',
    references: [
      'Legacy operability workbook (digitalmodel issue 7835), assumed C-based variant. Golden cases use synthetic inputs.',
      'EquiMar, Appendix B.1-B.2, equations 4-11. For zero location, Appendix B.1 gives A = 35/sqrt(k) hours and beta = 0.6 k^0.287.',
      'Kuwashima and Hogben, The estimation of persistence statistics from cumulative probabilities of wave height, NMI report R183, May 1984.',
      'Kuwashima and Hogben (1986), The estimation of wave height and wind speed persistence statistics from cumulative probability distributions, Coastal Engineering 9, 563-590.',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: 'main',
      section: 'weather_window.persistence.hs_persistence',
      note: 'Workbook coefficients are assumed. The original report and article have not been checked directly.',
    }],
    assumptions: [
      'The Weibull shape k and scale lam describe Hs over the period of interest, for example one month; fit them first '
        + '(digitalmodel weibull_from_binned_histogram) when only a binned histogram is known.',
      'Without x, the calm-duration CDF is given at x = 0.5, 1 and 1.5.',
      'The tau_storm_mean_days identity is not part of the workbook and has no golden case.',
    ],
    validity_range: [
      'Screening estimate of persistence statistics; not an operability acceptance and no weather-forecast uncertainty.',
      'Inputs for which P_below rounds to 0 or 1 are refused because the model is singular there.',
    ],
    warnings,
  };
}

// digitalmodel issue 7835 golden case 1: k = 1.8, lam = 2.0 m, h_t = 2.5 m.
const EXAMPLE = { k: 1.8, lam_m: 2.0, h_t_m: 2.5 };

module.exports = {
  name: 'hs_persistence',
  title: 'Hs persistence (assumed workbook variant)',
  description: 'Mean calm-spell duration in days and distribution below an Hs limit. Assumed workbook variant of Kuwashima-Hogben.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.weather_window.persistence.hs_persistence'],
  source: 'mcp-server/tools/hs-persistence.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'calm-spell persistence below an Hs limit', intro: 'estimate how long a calm spell below a wave-height limit lasts' },
    page: {
      summary: 'Mean duration of a calm spell with Hs below a working limit, the mean storm duration and the distribution of '
        + 'calm durations, from a 2-parameter Weibull of Hs. Screening estimate using an assumed workbook variant.',
      basis: 'The workbook uses C = Gamma(1 + 1/k)^k for A and beta. EquiMar Appendix B.1 uses k at zero location.',
      example: 'Monthly Hs follows a Weibull with shape 1.8 and scale 2.0 m. How long does a calm spell below Hs 2.5 m last on average?',
    },
  },
};
