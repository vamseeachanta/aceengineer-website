'use strict';

// Zheng, Hossain and Wang (2016) empirical peak resistance and peak depth of a spudcan (no skirt, L/D = 0) in stiff
// clay over soft clay. Port of digitalmodel.geotechnical.spudcan_zheng_2016.zheng_2016_peak_screen (#7713, #7845),
// with the interface depth limit and net pressure normalization from Zheng Eqs. 3-5.

// spudcan_zheng_2016.CALIBRATION_RANGE and _LABELS (Lee et al. 2022 section 7, combined data).
const CALIBRATION_RANGE = [
  ['su_ratio', 's_ub/s_ut', 0.25, 0.8],
  ['thickness_ratio', 't/D', 0.25, 2.5],
  ['gradient_ratio', 'kD/s_ub', 0, 3],
];
const REFERENCES = [
  'Zheng, Hossain and Wang (2016), Eqs. 3-5 (https://api.research-repository.uwa.edu.au/ws/files/18094301/Zheng_et_al_2016_Prediction_of_spudcan_penetration_resistance_profile_in_stiff_over_soft_clays.pdf)',
  'Lee et al. (2022), Ocean Engineering 266, 112657, accepted manuscript, Eqs. 2, 3, 6, 7 '
    + '(https://api.research-repository.uwa.edu.au/ws/files/245732991/Full_Text_AAM_Mitigation_of_punch_through.pdf)',
];
const NOT_ESTABLISHED = [
  'q_int and N_cd expressions (Lee et al. 2022 only, one source)',
  'ISO 19905-1:2016 punching form (two restatements not reconciled)',
];
const LIMITS = [
  'Generic spudcan, no skirt (L/D = 0); uniform stiff clay over soft clay, soft clay uniform or linear in depth.',
  'The fit applies to clay sensitivity around 2.8. Published scatter is large, especially for d_peak.',
  'No safety factor; in_calibration_range is not an installation acceptance.',
];

const kpa = description => ({ type: 'number', exclusiveMinimum: 0, maximum: 500, description });
const metres = description => ({ type: 'number', exclusiveMinimum: 0, maximum: 30, description });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['diameter_m', 'crust_thickness_m', 'su_crust_kpa', 'su_soft_kpa'],
  properties: {
    diameter_m: metres('Spudcan [m]'),
    crust_thickness_m: metres('Stiff layer t [m]'),
    su_crust_kpa: kpa('Stiff su_t [kPa]'),
    su_soft_kpa: kpa('Soft su_b at interface [kPa]'),
    soft_gradient_kpa_m: { type: 'number', minimum: 0, maximum: 20, description: 'Soft k [kPa/m]' },
    q_u0_kpa: { type: 'number', exclusiveMinimum: 0, maximum: 5000, description: 'Net lower bound q_u0 [kPa]' },
  },
};

// zheng_2016_normalised refuses s_ub/s_ut >= 1, after the schema has refused non-finite and non-positive values.
function crossCheck(a) {
  if (a.su_soft_kpa >= a.su_crust_kpa) return 'su_soft_kpa: must be weaker than su_crust_kpa (soft below stiff)';
  return null;
}

// Python format spec '.4g' for the warning text.
const g4 = x => String(Number(x.toPrecision(4)));

function compute(a) {
  const d = a.diameter_m;
  const t = a.crust_thickness_m;
  const sB = a.su_soft_kpa;
  const k = a.soft_gradient_kpa_m ?? 0;
  const ratios = { su_ratio: sB / a.su_crust_kpa, thickness_ratio: t / d, gradient_ratio: (k * d) / sB };
  // zheng_2016_normalised.
  const r = ratios.su_ratio;
  const x = (1 / r) * ratios.thickness_ratio ** 0.75 * Math.sqrt(1 + ratios.gradient_ratio);
  const qNorm = 6.35 + 5 * x ** 0.77;
  // Apply Eq. 4 in metres so the interface depth is exactly t even when (t / d) * d rounds down.
  const dPeak = Math.min(t, 1.3 * r ** 1.5 * t * Math.sqrt(1 + ratios.gradient_ratio));
  const qFit = qNorm * sB;
  const qU0 = a.q_u0_kpa ?? null;
  let status = 'not applied: q_u0_kpa not supplied';
  let qPeak = qFit;
  if (qU0 !== null) {
    status = qU0 > qFit ? 'governs' : 'does not govern';
    qPeak = Math.max(qFit, qU0);
  }
  const warnings = CALIBRATION_RANGE.filter(([key, , lo, hi]) => !(ratios[key] >= lo && ratios[key] <= hi))
    .map(([key, label, lo, hi]) => `${label} = ${g4(ratios[key])} is outside the calibration range ${lo}-${hi}`);
  const result = {
    q_peak_kpa: qPeak,
    q_peak_fit_kpa: qFit,
    q_peak_over_su_soft: qPeak / sB,
    d_peak_m: dPeak,
    d_peak_over_d: dPeak / d,
    peak_in_crust: dPeak < t,
    peak_force_kn: ((qPeak * Math.PI) / 4) * d * d,
    su_ratio: ratios.su_ratio,
    thickness_ratio: ratios.thickness_ratio,
    gradient_ratio: ratios.gradient_ratio,
    in_calibration_range: warnings.length === 0,
    lower_bound_status: status,
    q_u0_kpa: qU0,
    not_established: NOT_ESTABLISHED,
  };
  return {
    result,
    method: 'Zheng et al. (2016) Eqs. 3-5, L/D = 0. q_fit / s_ub = 6.35 + 5 [(s_ub/s_ut)^-1 (t/D)^0.75 (1 + kD/s_ub)^0.5]^0.77. '
      + 'Net pressure q_peak is the greater of q_fit and q_u0 when supplied. The bearing factor is q_peak / s_ub. '
      + 'd_peak / D = min(t/D, 1.3 (s_ub/s_ut)^1.5 (t/D) (1 + kD/s_ub)^0.5), measured at the widest section below mudline. '
      + 'Net resistance is q_peak times pi D^2 / 4. For total reaction add soil buoyancy (submerged unit weight times embedded volume). '
      + 'Calibration range s_ub/s_ut 0.25-0.8, t/D 0.25-2.5, kD/s_ub 0-3.0.',
    references: REFERENCES,
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: 'main',
      section: 'geotechnical.spudcan_zheng_2016.zheng_2016_peak_screen',
      note: 'Research screen. Compared in digitalmodel with 22 published centrifuge tests (q_peak predicted over measured 0.656 '
        + 'to 1.198); that comparison validates neither the fit nor the tests. The ISO 19905-1:2016 and SNAME T&RB 5-5A '
        + 'formulations are not established.',
    }],
    assumptions: [
      'Generic spudcan without a skirt (L/D = 0); s_ub is the soft-clay strength at the layer interface; k is its gradient below.',
      qU0 === null
        ? 'No lower bound q_u0 is applied: q_peak is the fitted value.'
        : `Lower bound q_u0 = ${qU0} kPa (resistance with the base at the stiff-clay surface) ${status === 'governs' ? 'governs' : 'does not govern'}.`,
    ],
    validity_range: LIMITS,
    warnings,
  };
}

const unitChecks = [
  {
    field: 'su_crust_kpa', unit: 'kPa', low: 5, high: 300,
    basis: 'stiff seabed clay layers over soft clay are of the order of 20 to 120 kPa (digitalmodel #7713; Lee et al. 2022 Table 2)',
    hint: 'A strength in MPa must be multiplied by 1000 and in psf divided by 20.9.',
  },
];

// Lee et al. (2022) Table 2, test T1 geometry: D = 12 m, t/D = 1, s_ut = 36 kPa, s_ubs = 14 kPa, k = 0.
const EXAMPLE = { diameter_m: 12, crust_thickness_m: 12, su_crust_kpa: 36, su_soft_kpa: 14 };

module.exports = {
  name: 'spudcan_stiff_over_soft_zheng_2016',
  listTitle: 'Zheng spudcan peak',
  title: 'Spudcan peak in stiff over soft clay (Zheng 2016 fit)',
  description: 'Net spudcan peak kPa, kN and depth in stiff clay over soft clay, Zheng et al. (2016).',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.geotechnical.spudcan_zheng_2016.zheng_2016_peak_screen'],
  source: 'mcp-server/tools/spudcan-stiff-over-soft-zheng-2016.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'digitalmodel geotechnical.spudcan_zheng_2016.zheng_2016_peak_screen (equal on every parity value), and a '
        + 'hand check of the tool example by Zheng et al. (2016) Eqs. 3-5 at the Lee et al. (2022) T1 geometry: s_ub/s_ut = '
        + '14 / 36 = 0.3889, t/D = 1, k = 0, so x = 2.5714 and q_fit = (6.35 + 5 x 2.5714^0.77) x 14 = 233.755 kPa; net '
        + 'resistance 233.755 x pi / 4 x 12^2 = 26 437.026 kN; d_peak = 1.3 x 0.3889^1.5 x 12 = 3.783 m.',
    },
    known_limits: [
      'The empirical fit is not compared with a measured case here; digitalmodel compares it with 22 published centrifuge tests, '
        + 'q_peak predicted over measured 0.656 to 1.198: from 34 % below to 20 % above the measured peak.',
      'Whether q_peak is a net or a gross pressure in the source is not established; the tool treats it as net and adds no soil buoyancy.',
      'Calibrated for s_ub/s_ut 0.25-0.8, t/D 0.25-2.5 and kD/s_ub 0-3 at clay sensitivity about 2.8; outside that the answer is given with a warning.',
      'The ISO 19905-1:2016 punching form and the Lee et al. (2022) q_int and N_cd expressions are not established, so no code spread is given.',
    ],
  },
  catalog: {
    label: { text: 'spudcan peak in stiff over soft clay (Zheng fit)', intro: 'estimate the peak net resistance of a spudcan in stiff clay over soft clay' },
    page: {
      summary: 'Net peak bearing pressure, net resistance and peak depth of a jack-up spudcan in a stiff clay layer over soft clay from '
        + 'the Zheng et al. (2016) empirical fit, with a calibration-range check. Research screen, no safety factor.',
      basis: 'Zheng et al. (2016) Eqs. 3-5 and Lee et al. (2022) Eqs. 2-3',
      example: 'A 12 m spudcan sits on a 12 m stiff clay layer of 36 kPa over soft clay of 14 kPa. What is the peak resistance '
        + 'and at what depth?',
    },
  },
};
