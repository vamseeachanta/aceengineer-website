'use strict';

// Legacy operability workbook, ported from digitalmodel.weather_window.persistence.hs_persistence
// (#7835, #7879, tail correction 7bf8f1d60c).
const { RefusedInput } = require('./common');
const { validate } = require('../validate');

const BASIS = 'Legacy operability workbook. Attribution to Kuwashima and Hogben (1986) is assumed.';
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

// Direct callers follow the same schema as MCP. Only finite JSON numbers are accepted:
// k in [0.5, 10], lam_m and h_t_m in (0, 30] m, optional x with 1–50 entries in [0, 100].
function compute(a) {
  const invalid = validate(inputSchema, a);
  if (invalid) throw new RefusedInput(invalid.replace(/^Input refused\. /, ''));
  const { k, lam_m: lam, h_t_m: ht } = a;
  const xs = a.x ?? DEFAULT_X;
  const t = (ht / lam) ** k;
  const p = -Math.expm1(-t);
  if (!(p > 0 && p < 1)) {
    throw new RefusedInput(`h_t_m: P_below = F(h_t) is ${p}; the persistence model is singular at 0 and 1. `
      + 'Choose a working limit inside the Hs distribution');
  }
  // Keep t = -ln(Q). Reconstructing the exceedance Q as 1 - p loses precision near p = 1.
  const meanFactor = gamma(1 + 1 / k);
  const c = meanFactor ** k;
  const aH = 35 / Math.sqrt(c);
  const beta = 0.6 * c ** 0.287;
  const storm = (aH / 24) * t ** -beta;
  const calm = Math.expm1(t) * storm;
  // kh_duration_shapes and kh_calm_duration_cdf.
  const hBar = lam * meanFactor;
  const alphaL = 0.267 * k * (ht / hBar) ** -0.4;
  // kh_duration_shapes also forms the storm-side constant C_g = Gamma(1 + 1/alpha_g)^alpha_g; digitalmodel raises an
  // overflow there for a working limit far below the mean Hs, so the tool refuses the same inputs.
  const alphaG = 0.267 * k * (ht / hBar) ** 0.4;
  if (!Number.isFinite(gamma(1 + 1 / alphaG))) {
    throw new RefusedInput(`h_t_m: the working limit is too far below the mean Hs ${hBar.toPrecision(4)} m for the `
      + 'storm-duration shape; raise h_t_m');
  }
  const cL = gamma(1 + 1 / alphaL) ** alphaL;
  const cdf = xs.map((x, i) => {
    const power = x ** alphaL;
    // expm1(-Infinity) would hide a power overflow behind a CDF of 1.
    if (!Number.isFinite(power)) {
      throw new RefusedInput(`x.${i}: x^alpha_l overflows at this working limit. Reduce this duration ratio`);
    }
    return -Math.expm1(-cL * power);
  });
  const result = {
    P_below: p,
    tau_calm_mean_days: calm,
    tau_storm_mean_days: storm,
    x: [...xs],
    calm_duration_cdf: cdf,
  };
  if (![calm, storm, ...cdf].every(Number.isFinite)) {
    throw new RefusedInput('The durations fall outside the numeric range of this method');
  }
  return {
    result,
    method: BASIS + ' For t = (h_t/lam)^k, P_below = 1 - exp(-t). The workbook uses C = Gamma(1 + 1/k)^k, '
      + 'A = 35/sqrt(C) hours and beta = 0.6 C^0.287. In days, mean storm duration tau_g = A t^(-beta) / 24 '
      + 'and mean calm duration tau_l = expm1(t) tau_g. With h_bar = lam Gamma(1 + 1/k), '
      + 'alpha_l = 0.267 k (h_t/h_bar)^(-0.4) and C_l = Gamma(1 + 1/alpha_l)^alpha_l, '
      + 'P(tau < x tau_l) = 1 - exp(-C_l x^alpha_l).',
    references: [
      BASIS + ' The constants are unconfirmed.',
      'digitalmodel issue 7835 checks the workbook formulas with synthetic inputs.',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: 'main',
      section: 'weather_window.persistence.hs_persistence',
      note: BASIS + ' The calculation uses the Hs distribution alone.',
    }],
    assumptions: [
      'The Weibull shape k and scale lam describe Hs over the period of interest, for example one month; fit them first '
        + '(digitalmodel weibull_from_binned_histogram) when only a binned histogram is known.',
      'Without x, the calm-duration CDF is given at x = 0.5, 1 and 1.5.',
      'The tau_storm_mean_days identity is not part of the workbook and has no golden case.',
    ],
    validity_range: [
      'Screening estimate of persistence statistics; not an operability acceptance and no weather-forecast uncertainty.',
      'The tool refuses P_below rounded to 0 or 1 and duration powers outside the numeric range.',
    ],
    warnings: [],
  };
}

// digitalmodel issue 7835 golden case 1: k = 1.8, lam = 2.0 m, h_t = 2.5 m.
const EXAMPLE = { k: 1.8, lam_m: 2.0, h_t_m: 2.5 };

module.exports = {
  name: 'hs_persistence',
  listTitle: 'Calm spells',
  title: 'Calm-spell persistence from an Hs Weibull',
  description: 'Mean calm-spell duration in days and its distribution below an Hs limit. Workbook method, Kuwashima-Hogben attribution assumed.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.weather_window.persistence.hs_persistence'],
  source: 'mcp-server/tools/hs-persistence.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'The engine and workbook share the same formulas. For the three synthetic workbook cases in digitalmodel issue 7835, '
        + 'P_below, tau_calm_mean_days and the CDF at x = 0.5, 1 and 1.5 agree to 1e-6 relative. Case 1 gives '
        + 'P = 0.77559454 and tau_l = 4.46491738 days. The pinned digitalmodel revision 825e3f83 predates the tail correction '
        + 'in 7bf8f1d60c. The 6 cases reach only t = 8 and do not test the extreme tail. The corrected tool differs from that '
        + 'revision of weather_window.persistence.hs_persistence by at most 1.22e-14 relative across 58 values.',
    },
    known_limits: [
      BASIS + ' The use of C = Gamma(1 + 1/k)^k in A and beta has not been verified against the paper.',
      'The tool computes tau_storm_mean_days directly from t. It equals tau_l (1 - P)/P before rounding. The workbook has no storm check.',
      'Hs is taken as one 2-parameter Weibull over the period; seasonal change within the period is not modelled.',
      'Statistics from the distribution only; no Hs time series is used, and there is no weather-forecast uncertainty.',
      'The tool refuses P_below rounded to 0 or 1 and duration powers outside the numeric range.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'calm-spell persistence below an Hs limit', intro: 'estimate how long a calm spell below a wave-height limit lasts' },
    page: {
      summary: 'Mean duration of a calm spell with Hs below a working limit, the mean storm duration and the distribution of '
        + 'calm durations, estimated from a two-parameter Weibull distribution of Hs.',
      basis: BASIS,
      example: 'Monthly Hs follows a Weibull with shape 1.8 and scale 2.0 m. How long does a calm spell below Hs 2.5 m last on average?',
    },
  },
};
