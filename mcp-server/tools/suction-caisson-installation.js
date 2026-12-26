'use strict';

// Suction caisson (skirted anchor) installation in clay: skirt penetration resistance, required and allowable
// underpressure and soil plug heave. Port of digitalmodel.geotechnical.suction_caisson_installation
// .suction_caisson_installation (#8131, part of digitalmodel#7318), with the same order of arithmetic.
const { exceeds, atMost } = require('../limits');

const REFERENCES = [
  'DNV-RP-E303 (October 2005) Appendix A, Eq. (A-1): Qtot = Awall alpha su,D + (Nc su,tip + gamma\' z) Atip',
  'DNV-RP-E303 (October 2005) Appendix A, Eq. (A-2): necessary underpressure (Qtot - W\') / Ain',
  'DNV-RP-E303 (October 2005) Appendix A, Eq. (A-3): allowable underpressure Nc (2/3) su,tip + Ainside alpha su,D / Ain, Nc 6.2 to 9',
  'DNV-RP-E303 (October 2005) Appendix A, Section A2.4: plug heave, 50 % of the self-weight penetration volume goes inside',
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
    gamma_kn_m3: { type: 'number', minimum: 0, maximum: 15, description: 'Soil γ\' [kN/m3]' },
    weight_kn: { type: 'number', minimum: 0, maximum: 1e6, description: 'Anchor W\' [kN]' },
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
  if (!within) warnings.push('The necessary underpressure exceeds the allowable underpressure (A-3): plug heave failure before full penetration.');
  if (required <= 0) warnings.push('The submerged weight alone penetrates the skirt to this depth: no underpressure is needed.');
  warnings.push('Plain skirt: inside stiffeners (A2.2), thixotropy after a stop (A3.1), cavitation and wall buckling are not checked.');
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
    method: 'DNV-RP-E303 (October 2005) Appendix A for a plain cylindrical skirt in clay: Eq. (A-1) side shear on the inside and '
      + 'outside wall area plus tip bearing on the rim area; Eq. (A-2) necessary underpressure on the inside plan area; Eq. (A-3) '
      + 'allowable underpressure against plug heave with 2/3 of the tip strength; Section A2.4 heave from the skirt volume, '
      + 'halved over the self-weight penetration.',
    references: [...REFERENCES],
    citations: [{
      code_id: 'DNV-RP-E303', publisher: 'DNV', revision: 'October 2005',
      section: 'Appendix A, Eq. (A-1) to (A-3), Section A2.4',
      note: 'Equation and section numbers only, as ported by digitalmodel geotechnical.suction_caisson_installation (#8131).',
    }],
    assumptions: [
      'Strengths are the depth averages the equations use: average DSS su over the penetration and the mean of compression, '
        + 'extension and DSS su at tip level.',
      'alpha, Nc at the tip and Nc in (A-3) are the caller\'s choice; the RP gives Nc 6.2 to 9 by depth/diameter ratio.',
    ],
    validity_range: [
      'Clay only, a plain skirt without stiffeners, uniform wall thickness; no sand layers or boulders (A2.3).',
      'Screening at one penetration depth; holding capacity (Section 4) is not computed.',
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
  description: 'Suction caisson install in clay, DNV-RP-E303 App. A. Plain skirt only.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'within_allowable', pass: true }],
  portedFrom: ['digitalmodel.geotechnical.suction_caisson_installation.suction_caisson_installation'],
  source: 'mcp-server/tools/suction-caisson-installation.js',
  links: {},
  example: EXAMPLE,
  // DNV-RP-E303 October 2005 was read; no publisher page records a later edition, so it is not established here.
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  catalog: {
    label: { text: 'suction caisson installation', intro: 'check the underpressure to install a suction anchor in clay' },
    page: {
      summary: 'Penetration resistance of a suction caisson skirt in clay, the underpressure needed to reach the target depth, '
        + 'the allowable underpressure against plug heave and the heave inside the skirt, to DNV-RP-E303 (2005) Appendix A.',
      basis: 'DNV-RP-E303 (October 2005) Appendix A, as ported by digitalmodel',
      example: 'A 5 m diameter suction anchor with a 0.025 m skirt wall is pushed 10 m into clay with an average DSS strength of '
        + '20 kPa and 30 kPa at the tip. With alpha 0.5, Nc 7.5 at the tip, Nc 9 for heave, a soil effective unit weight of 6 kN '
        + 'per cubic metre and 500 kN submerged weight, what underpressure is needed and is it below the allowable value?',
    },
  },
};
