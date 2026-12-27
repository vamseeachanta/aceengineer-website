'use strict';

// Suction caisson (skirted anchor) installation in clay: skirt penetration resistance, required and allowable
// underpressure and soil plug heave. Port of digitalmodel.geotechnical.suction_caisson_installation
// .suction_caisson_installation (#8131, part of digitalmodel#7318), with the same order of arithmetic. With `stiffeners`
// the tool ports .stiffened_caisson_installation (#8264): inside ring stiffeners by Section A2.2 on linear strength profiles.
const { exceeds, atMost } = require('../limits');
const { RefusedInput } = require('./common');

const REFERENCES = [
  'DNV-RP-E303 (October 2005) Appendix A, Eq. (A-1): Qtot = Awall alpha su,D + (Nc su,tip + gamma\' z) Atip',
  'DNV-RP-E303 (October 2005) Appendix A, Eq. (A-2): necessary underpressure (Qtot - W\') / Ain',
  'DNV-RP-E303 (October 2005) Appendix A, Eq. (A-3): allowable underpressure Nc (2/3) su,tip + Ainside alpha su,D / Ain, Nc 6.2 to 9',
  'DNV-RP-E303 (October 2005) Appendix A, Section A2.4: plug heave, 50 % of the self-weight penetration volume goes inside',
];
const STIFFENED_REFERENCE = 'DNV-RP-E303 (October 2005) Appendix A, Section A2.2: inside ring stiffeners (inside wall shear by '
  + 'plug stand depth and trapped water or clay, stiffener bearing); Section A2.4: stiffener volume added to the heave';

// Section A2.2: stiffeners closer than about 10 stiffener widths may interact (digitalmodel constant).
const STIFFENER_INTERACTION_SPACING_WIDTHS = 10.0;
// Text of digitalmodel STIFFENED_NOT_ESTABLISHED, compared by the parity suite.
const STIFFENED_NOT_ESTABLISHED = [
  'plug stand depth: a caller input; A2.2 derives it from the plug weight against a '
    + 'percentage of the triaxial compression strength from special extension-then-'
    + 'compression tests, which this function does not hold',
  'stiffener bearing capacity factor: a caller input; A2.2 states it is likely below '
    + 'the homogeneous-soil value and gives no number',
  'interaction between stiffeners closer than about 10 widths: flagged, not reduced',
  'extra heave from a standing plug or trapped water (A2.4): not included',
  'stiffener bearing in the allowable underpressure (A-3): not included',
  'outside stiffeners (A2.3): not modelled; the RP recommends not to use them',
];

const stiffenersSchema = {
  type: 'object',
  additionalProperties: false,
  description: 'Inside rings (A2.2); replaces su_*_avg',
  required: ['heights_m', 'width_m', 'height_m', 'nc_stiffener', 'plug_stand_depth_m', 'su_dss_mudline_kpa',
    'su_dss_gradient_kpa_m', 'su_av_mudline_kpa', 'su_av_gradient_kpa_m'],
  properties: {
    heights_m: {
      type: 'array', minItems: 1, maxItems: 10, description: 'Up from the skirt tip [m]',
      items: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: '[m]' },
    },
    width_m: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Radial [m]' },
    height_m: { type: 'number', minimum: 0, maximum: 2, description: 'Vertical [m]' },
    nc_stiffener: { type: 'number', exclusiveMinimum: 0, maximum: 20, description: '[dimensionless]' },
    plug_stand_depth_m: { type: 'number', minimum: 0, maximum: 100, description: '[m]' },
    su_remoulded_upper_kpa: { type: 'number', minimum: 0, maximum: 1000, description: 'Clay trapped [kPa]' },
    su_dss_mudline_kpa: { type: 'number', minimum: 0, maximum: 1000, description: '[kPa]' },
    su_dss_gradient_kpa_m: { type: 'number', minimum: 0, maximum: 100, description: '[kPa/m]' },
    su_av_mudline_kpa: { type: 'number', minimum: 0, maximum: 1000, description: '[kPa]' },
    su_av_gradient_kpa_m: { type: 'number', minimum: 0, maximum: 100, description: '[kPa/m]' },
  },
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  // su_dss_avg_kpa and su_tip_avg_kpa (plain skirt) or stiffeners: checked in crossCheck.
  required: ['diameter_m', 'wall_thickness_m', 'penetration_m', 'alpha', 'nc_tip', 'nc_heave', 'gamma_kn_m3', 'weight_kn'],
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
    stiffeners: stiffenersSchema,
  },
};

function crossCheck(a) {
  const averages = [a.su_dss_avg_kpa, a.su_tip_avg_kpa].filter(v => v !== undefined).length;
  if (a.stiffeners !== undefined && averages) {
    return 'give su_dss_avg_kpa and su_tip_avg_kpa for a plain skirt or stiffeners with strength profiles, not both';
  }
  if (a.stiffeners === undefined && averages < 2) {
    return 'give su_dss_avg_kpa and su_tip_avg_kpa, or stiffeners with the strength profiles';
  }
  if (a.stiffeners !== undefined) {
    const heights = [...a.stiffeners.heights_m].sort((x, y) => x - y);
    if (heights.some((h, i) => i > 0 && Math.abs(h - heights[i - 1]) <= 1e-9 * Math.max(Math.abs(h), Math.abs(heights[i - 1])))) {
      return 'stiffeners.heights_m must not repeat a height';
    }
    const ringInner = a.diameter_m - 2.0 * a.wall_thickness_m - 2.0 * a.stiffeners.width_m;
    if (ringInner <= 0.0 || Math.abs(ringInner) <= 1e-9 * a.diameter_m) {
      return 'stiffeners.width_m must be less than half the inside diameter';
    }
  }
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

// alpha * integral of su_DSS = su0 + k*depth over [top, bottom], times the perimeter (digitalmodel _wall_shear).
function wallShear(perimeter, alpha, su0, k, top, bottom) {
  const length = bottom - top;
  if (length <= 0.0) return 0.0;
  return perimeter * alpha * length * (su0 + k * 0.5 * (top + bottom));
}

const sameAs = (x, y) => Math.abs(x - y) <= 1e-9 * Math.max(Math.abs(x), Math.abs(y));

function computeStiffened(a) {
  const s = a.stiffeners;
  const d = a.diameter_m;
  const t = a.wall_thickness_m;
  const z = a.penetration_m;
  const sd0 = s.su_dss_mudline_kpa;
  const sdk = s.su_dss_gradient_kpa_m;
  const sa0 = s.su_av_mudline_kpa;
  const sak = s.su_av_gradient_kpa_m;
  const alpha = a.alpha;
  const w = s.width_m;
  const stand = s.plug_stand_depth_m;
  const zSw = Math.min(a.self_weight_depth_m || 0, z);
  const heights = [...s.heights_m].sort((x, y) => x - y);
  const inner = d - 2.0 * t;
  const ringInner = inner - 2.0 * w;
  const suAv = depth => sa0 + sak * depth;

  const aTip = Math.PI / 4.0 * (d * d - inner * inner);
  const aIn = Math.PI / 4.0 * inner * inner;
  const aRing = Math.PI / 4.0 * (inner * inner - ringInner * ringInner);
  const embedded = heights.filter(h => h < z && !sameAs(h, z));
  const engineWarnings = [];

  const outside = wallShear(Math.PI * d, alpha, sd0, sdk, 0.0, z);
  const pIn = Math.PI * inner;
  let bearingHeights = embedded;
  let condition;
  let inside;
  if (!embedded.length) {
    condition = 'no stiffeners';
    inside = wallShear(pIn, alpha, sd0, sdk, 0.0, z);
  } else {
    const firstDepth = z - embedded[0];
    const below = wallShear(pIn, alpha, sd0, sdk, firstDepth, z);
    const gaps = embedded.slice(1).map((h, i) => h - embedded[i]);
    if (embedded.length === 1) {
      condition = 'gap above first stiffener to plug return depth';
      inside = below + wallShear(pIn, alpha, sd0, sdk, Math.min(stand, firstDepth), firstDepth);
    } else {
      // A2.2: water is trapped where the plug stands deeper than the distance between stiffeners.
      const water = new Set(gaps.map(g => stand > g));
      if (water.size > 1) {
        throw new RefusedInput('stiffener spacings give water in one compartment and clay in another; mixed compartment '
          + 'conditions are not modelled. Check stiffeners.heights_m and stiffeners.plug_stand_depth_m');
      }
      if (water.has(true)) {
        condition = 'water trapped between stiffeners';
        inside = below;
      } else {
        if (s.su_remoulded_upper_kpa === undefined) {
          throw new RefusedInput('stiffeners.su_remoulded_upper_kpa is needed when clay is trapped between stiffeners '
            + '(plug stand depth at most every stiffener spacing)');
        }
        condition = 'clay trapped between stiffeners';
        inside = below + pIn * firstDepth * s.su_remoulded_upper_kpa;
        bearingHeights = embedded.slice(0, 1);
      }
    }
    if (gaps.some(g => g < STIFFENER_INTERACTION_SPACING_WIDTHS * w)) {
      engineWarnings.push('Stiffeners closer than about 10 times the stiffener width may interact; the resistance may be '
        + 'less than the sum (A2.2).');
    }
  }

  let bearing = 0;
  for (const h of bearingHeights) bearing += s.nc_stiffener * suAv(z - h) * aRing;
  const tip = (a.nc_tip * suAv(z) + a.gamma_kn_m3 * z) * aTip;
  const total = outside + inside + bearing + tip;
  const required = (total - a.weight_kn) / aIn;
  const allowable = a.nc_heave * (2.0 / 3.0) * suAv(z) + inside / aIn;
  const within = atMost(required, allowable);
  const heave = (aTip * (z - 0.5 * zSw) + aRing * s.height_m * embedded.length) / aIn;

  const warnings = [...engineWarnings];
  if (!within) warnings.push('The necessary underpressure exceeds the allowable underpressure (A-3): plug heave failure before full penetration.');
  if (required <= 0) {
    warnings.push('At this penetration the submerged weight is at least the penetration resistance: no underpressure is '
      + 'needed at this depth only. Shallower depths are not checked and may need underpressure: the resistance can fall '
      + 'with depth when a further stiffener enters the soil or the inside wall changes to the remoulded strength (A2.2).');
  }
  if (heights.length > embedded.length) warnings.push('Stiffeners at or above the mudline at this penetration add nothing.');
  warnings.push('Thixotropy after a stop (A3.1), cavitation and wall buckling are not checked.');
  return {
    result: {
      outside_shear_kn: outside,
      inside_shear_kn: inside,
      stiffener_bearing_kn: bearing,
      tip_resistance_kn: tip,
      penetration_resistance_kn: total,
      required_underpressure_kpa: required,
      allowable_underpressure_kpa: allowable,
      within_allowable: within,
      plug_heave_m: heave,
      inside_wall_condition: condition,
      not_established: [...STIFFENED_NOT_ESTABLISHED],
    },
    method: 'DNV-RP-E303 (October 2005) Appendix A with inside ring stiffeners (Section A2.2) on linear strength profiles: '
      + 'outside wall shear alpha su_DSS over the full depth; inside wall shear as outside below the lowest stiffener, with '
      + 'one stiffener zero from the mudline to the plug stand depth, with more stiffeners zero when water is trapped or the '
      + 'remoulded strength when clay is trapped; stiffener bearing Nc su_av times the ring area (with clay trapped only the '
      + 'lowest stiffener bears); tip bearing on su_av at the tip; Eq. (A-2) and (A-3) with the inside shear above; '
      + 'Section A2.4 heave with the stiffener volume added.',
    references: [...REFERENCES, STIFFENED_REFERENCE],
    citations: [{
      code_id: 'DNV-RP-E303', publisher: 'DNV', revision: 'October 2005',
      section: 'Appendix A, Eq. (A-1) to (A-3), Sections A2.2 and A2.4',
      note: 'Equation and section numbers only, as ported by digitalmodel geotechnical.suction_caisson_installation '
        + '.stiffened_caisson_installation (#8264).',
    }],
    assumptions: [
      'su_DSS (wall shear) and su_av, the mean of triaxial compression, extension and DSS strengths (tip and stiffener '
        + 'bearing), are linear in depth below the mudline.',
      'Stiffener heights are measured up from the skirt tip; a stiffener is in the soil when its height is below the penetration.',
      'The plug stand depth and the stiffener bearing factor are the caller\'s inputs: A2.2 gives no number for either.',
    ],
    validity_range: [
      'Clay only, inside ring stiffeners of one width and height, uniform wall thickness; outside stiffeners (A2.3) are '
        + 'not modelled. Every compartment between stiffeners must hold the same condition, water or clay.',
      'Screening at one penetration depth; holding capacity (Section 4) is not computed.',
    ],
    warnings,
  };
}

function compute(a) {
  if (a.stiffeners !== undefined) return computeStiffened(a);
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
      'Clay only, a plain skirt (give stiffeners for inside ring stiffeners), uniform wall thickness; no sand layers or boulders (A2.3).',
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
  description: 'Suction caisson install, clay, DNV-RP-E303 App. A. Plain skirt or rings.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'within_allowable', pass: true }],
  portedFrom: [
    'digitalmodel.geotechnical.suction_caisson_installation.suction_caisson_installation',
    'digitalmodel.geotechnical.suction_caisson_installation.stiffened_caisson_installation',
  ],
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
