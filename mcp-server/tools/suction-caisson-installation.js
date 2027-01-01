'use strict';

// Suction caisson (skirted anchor) installation in clay: skirt penetration resistance, required and allowable
// underpressure and soil plug heave. Port of digitalmodel.geotechnical.suction_caisson_installation
// .suction_caisson_installation (#8131, part of digitalmodel#7318), with the same order of arithmetic.
const { exceeds, atMost } = require('../limits');

const BASIS = 'DNV-RP-E303 (October 2005) Appendix A';
const REFERENCES = [
  `Assumed attribution to ${BASIS}, Eq. (A-1) for penetration resistance`,
  `Assumed attribution to ${BASIS}, Eq. (A-2) for required underpressure`,
  `Assumed attribution to ${BASIS}, Eq. (A-3) for allowable underpressure`,
  `Assumed attribution to ${BASIS}, Section A2.4 for plug heave`,
];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['diameter_m', 'wall_thickness_m', 'penetration_m', 'su_dss_avg_kpa', 'su_tip_avg_kpa', 'alpha', 'nc_tip',
    'nc_heave', 'gamma_kn_m3', 'weight_kn'],
  properties: {
    diameter_m: { type: 'number', minimum: 0.5, maximum: 50, description: '[m]' },
    wall_thickness_m: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: '[m]' },
    penetration_m: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: 'z [m]' },
    su_dss_avg_kpa: { type: 'number', exclusiveMinimum: 0, maximum: 1000, description: '[kPa]' },
    su_tip_avg_kpa: { type: 'number', exclusiveMinimum: 0, maximum: 1000, description: '[kPa]' },
    alpha: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: '[dimensionless]' },
    nc_tip: { type: 'number', exclusiveMinimum: 0, maximum: 20, description: '[dimensionless]' },
    nc_heave: { type: 'number', minimum: 6.2, maximum: 9, description: '[dimensionless]' },
    gamma_kn_m3: { type: 'number', minimum: 0, maximum: 15, description: 'γ\' [kN/m3]' },
    weight_kn: { type: 'number', minimum: 0, maximum: 1e6, description: 'W\' [kN]' },
    self_weight_depth_m: { type: 'number', minimum: 0, maximum: 100, description: 'Default 0 [m]' },
  },
};

function crossCheck(a) {
  if (!(a.diameter_m - 2.0 * a.wall_thickness_m > 1e-9 * a.diameter_m)) {
    return 'wall_thickness_m must be less than half of diameter_m';
  }
  if (a.self_weight_depth_m !== undefined && exceeds(a.self_weight_depth_m, a.penetration_m)) {
    return 'self_weight_depth_m must be at most penetration_m';
  }
  return null;
}

const unitChecks = [
  {
    field: 'su_dss_avg_kpa', unit: 'kPa', low: 0.5, high: 300,
    basis: 'soft to firm seabed clay over a caisson skirt has about 1 to 100 kPa',
    hint: 'A strength in MPa must be multiplied by 1000 and in psf divided by 20.9.',
  },
  {
    field: 'wall_thickness_m / diameter_m', unit: '—', low: 0.001, high: 0.05,
    value: a => a.wall_thickness_m / a.diameter_m,
    basis: 'steel skirts are about D/200 to D/100 thick',
    hint: 'wall_thickness_m is in metres: a thickness in mm must be divided by 1000.',
  },
];

function compute(a) {
  const d = a.diameter_m;
  const t = a.wall_thickness_m;
  const z = a.penetration_m;
  const suD = a.su_dss_avg_kpa;
  const suTip = a.su_tip_avg_kpa;
  const alpha = a.alpha;
  const gamma = a.gamma_kn_m3;
  const weight = a.weight_kn;
  const zSw = Math.min(a.self_weight_depth_m || 0, z);
  const inner = d - 2.0 * t;

  const aWall = Math.PI * (d + inner) * z;
  const aTip = Math.PI / 4.0 * (d * d - inner * inner);
  const aIn = Math.PI / 4.0 * inner * inner;
  const aInside = Math.PI * inner * z;

  const side = aWall * alpha * suD;
  const tip = (a.nc_tip * suTip + gamma * z) * aTip;
  const total = side + tip;
  const required = (total - weight) / aIn;
  const allowable = a.nc_heave * (2.0 / 3.0) * suTip + alpha * suD * aInside / aIn;
  const within = atMost(required, allowable);
  const heave = aTip * (z - 0.5 * zSw) / aIn;

  const warnings = [];
  if (!within) warnings.push('The necessary underpressure exceeds the allowable underpressure against plug heave at this depth.');
  if (required <= 0) warnings.push('The submerged weight equals or exceeds the resistance at this depth. No underpressure is needed here.');
  warnings.push('Plain skirt only. Inside stiffeners, thixotropy after a stop, cavitation and wall buckling are not checked.');
  return {
    result: {
      side_shear_kn: side,
      tip_resistance_kn: tip,
      penetration_resistance_kn: total,
      required_underpressure_kpa: required,
      allowable_underpressure_kpa: allowable,
      within_allowable: within,
      plug_heave_m: heave,
    },
    method: `The attribution of the digitalmodel equations and factors to ${BASIS} is assumed. `
      + 'For a plain cylindrical skirt in clay, Eq. (A-1) combines side shear on the inside and '
      + 'outside wall area plus tip bearing on the rim area; Eq. (A-2) necessary underpressure on the inside plan area; Eq. (A-3) '
      + 'allowable underpressure against plug heave with 2/3 of the tip strength; Section A2.4 heave from the skirt volume, '
      + 'halved over the self-weight penetration.',
    references: [...REFERENCES],
    citations: [{
      code_id: 'DNV-RP-E303', publisher: 'DNV', revision: 'October 2005',
      section: 'Appendix A, Eq. (A-1) to (A-3), Section A2.4',
      note: 'Clause numbers, equations, factors and heave allocation are assumed from digitalmodel and unverified against DNV.',
    }],
    assumptions: [
      'Strengths are the depth averages the equations use: average DSS su over the penetration and the mean of compression, '
        + 'extension and DSS su at tip level.',
      'The caller supplies alpha and both Nc factors. The model assumes a heave Nc range of 6.2 to 9.',
    ],
    validity_range: [
      'Clay only, a plain skirt without stiffeners, uniform wall thickness; no sand layers or boulders.',
      'Screening at one penetration depth; holding capacity is not computed.',
    ],
    warnings,
  };
}

// Synthetic 5 m caisson chosen for hand arithmetic, the engine's worked test case:
// Q = 1030.446875 pi = 3237.244 kN, required 142.237 kPa, allowable 25820/99 = 260.808 kPa.
const EXAMPLE = {
  diameter_m: 5, wall_thickness_m: 0.025, penetration_m: 10, su_dss_avg_kpa: 20, su_tip_avg_kpa: 30, alpha: 0.5,
  nc_tip: 7.5, nc_heave: 9, gamma_kn_m3: 6, weight_kn: 500,
};

module.exports = {
  name: 'suction_caisson_installation',
  title: 'Suction caisson installation in clay (DNV-RP-E303)',
  description: 'Suction caisson in clay. Plain skirt. DNV-RP-E303 basis assumed.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'within_allowable', pass: true }],
  portedFrom: ['digitalmodel.geotechnical.suction_caisson_installation.suction_caisson_installation'],
  source: 'mcp-server/tools/suction-caisson-installation.js',
  links: {},
  example: EXAMPLE,
  // https://www.dnv.com/energy/standards-guidelines/dnv-rp-e303-geotechnical-design-and-installation-of-suction-anchors-in-clay/
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The engine\'s hand-worked 5 m caisson (the digitalmodel #7318 test case), '
        + 'which is the tool example, with digitalmodel parity at adc01c81 (5 cases, tolerance 1e-9 relative) on the same equations. '
        + 'Hand check: Q = (995 + 35.446875) pi = 3,237.244 kN, required (3,237.244 - 500) / 19.244 = 142.237 kPa, '
        + 'allowable 9 x 2/3 x 30 + 495 / 6.125625 = 25,820/99 = 260.808 kPa.',
    },
    known_limits: [
      'No published installation case or field record is compared; the example caisson and soil are invented.',
      'The DNV-RP-E303 (2005) Appendix A equation and clause attribution is assumed from digitalmodel and has not been read against DNV.',
      'Plain skirt only: inside ring stiffeners add bearing and change the inside shear, and are not modelled here '
        + '(digitalmodel stiffened_caisson_installation covers them and is not ported), so the result does not apply to a stiffened skirt.',
      'One penetration depth with depth-averaged strengths: the underpressure profile over the whole penetration, layered or sandy soil, '
        + 'set-up after a stop, cavitation and skirt buckling are not checked.',
      'alpha and both Nc factors come from the user; no value is built in.',
    ],
  },
  catalog: {
    label: { text: 'suction caisson installation', intro: 'check the underpressure to install a suction anchor in clay' },
    page: {
      summary: 'Penetration resistance, required and allowable underpressure and plug heave for a plain skirt in clay at one depth.',
      basis: `digitalmodel, assumed attribution to ${BASIS}. DNV lists April 2017, amended October 2021.`,
      example: 'A 5 m diameter suction anchor with a 0.025 m skirt wall is pushed 10 m into clay with an average DSS strength of '
        + '20 kPa and 30 kPa at the tip. With alpha 0.5, Nc 7.5 at the tip, Nc 9 for heave, a soil effective unit weight of 6 kN '
        + 'per cubic metre and 500 kN submerged weight, what underpressure is needed and is it below the allowable value?',
    },
  },
};
