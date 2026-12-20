'use strict';

// Port of digitalmodel.geotechnical.mudmat.mudmat_bearing_capacity.
const { RefusedInput } = require('./common');
const { exceeds } = require('../limits');

const DRAINED_ONLY = ['friction_angle_deg', 'effective_cohesion_kpa', 'interface_friction_angle_deg'];
const radians = degrees => (degrees * Math.PI) / 180;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['width_b_m', 'length_l_m', 'embedment_depth_m', 'condition', 'submerged_unit_weight_kn_m3', 'vertical_load_kn'],
  properties: {
    width_b_m: { type: 'number', minimum: 0.1, maximum: 100, description: 'Shorter plan dimension B [m]' },
    length_l_m: { type: 'number', minimum: 0.1, maximum: 100, description: 'Longer plan dimension L [m], at least B' },
    embedment_depth_m: { type: 'number', minimum: 0, maximum: 20, description: 'Depth of the base below the seabed [m]. Use 0 for a mat on the surface' },
    condition: { enum: ['undrained', 'drained'], description: 'undrained uses undrained_shear_strength_kpa. drained uses friction_angle_deg and effective_cohesion_kpa' },
    submerged_unit_weight_kn_m3: { type: 'number', minimum: 1, maximum: 15, description: 'Submerged (effective) soil unit weight [kN/m3]' },
    vertical_load_kn: { type: 'number', exclusiveMinimum: 0, maximum: 1000000, description: 'Vertical load V on the base [kN], downward' },
    horizontal_load_kn: { type: 'number', minimum: 0, maximum: 1000000, description: 'Size of the horizontal load H at base level [kN]. Default 0' },
    moment_knm: { type: 'number', minimum: -10000000, maximum: 10000000, description: 'Overturning moment at base level [kNm], including the moment of any horizontal load above the base. Default 0' },
    eccentricity_axis: { enum: ['B', 'L'], description: 'Plan direction in which the moment displaces the vertical load. Default B' },
    undrained_shear_strength_kpa: { type: 'number', minimum: 0.1, maximum: 1000, description: 'Undrained shear strength su [kPa], one value. Required for undrained' },
    friction_angle_deg: { type: 'number', minimum: 1, maximum: 45, description: 'Effective friction angle of the soil [deg]. Required for drained' },
    effective_cohesion_kpa: { type: 'number', minimum: 0, maximum: 500, description: "Effective cohesion c' [kPa], drained only. Default 0" },
    interface_friction_angle_deg: { type: 'number', minimum: 1, maximum: 45, description: 'Friction angle between base and soil for sliding [deg], drained only, at most friction_angle_deg. Default friction_angle_deg' },
  },
};

function crossCheck(args) {
  if (exceeds(args.width_b_m, args.length_l_m)) return 'width_b_m must be at most length_l_m';
  if (args.condition === 'undrained') {
    if (args.undrained_shear_strength_kpa === undefined) return 'undrained_shear_strength_kpa is required when condition is undrained';
    const extra = DRAINED_ONLY.find(key => args[key] !== undefined);
    if (extra) return `${extra} applies only when condition is drained`;
    return null;
  }
  if (args.friction_angle_deg === undefined) return 'friction_angle_deg is required when condition is drained';
  if (args.undrained_shear_strength_kpa !== undefined) return 'undrained_shear_strength_kpa applies only when condition is undrained';
  if (args.interface_friction_angle_deg !== undefined
    && exceeds(args.interface_friction_angle_deg, args.friction_angle_deg)) return 'interface_friction_angle_deg must be at most friction_angle_deg';
  return null;
}

function undrainedFactors(ratio, k, mobilised) {
  return {
    bearing: { nc: 2 + Math.PI, nq: 1, ngamma: 0 },
    shape: { sc: 1 + 0.2 * ratio, sq: 1, sgamma: 1 },
    depth: { dc: 1 + 0.4 * k, dq: 1, dgamma: 1 },
    inclination: { ic: mobilised === 0 ? 1 : 0.5 + 0.5 * Math.sqrt(1 - Math.min(mobilised, 1)), iq: 1, igamma: 1 },
  };
}

function drainedFactors(phi, ratio, k, horizontal, vertical, cohesionForce) {
  const tan = Math.tan(phi);
  const nq = Math.exp(Math.PI * tan) * Math.tan(Math.PI / 4 + phi / 2) ** 2;
  const nc = (nq - 1) / tan;
  const dq = 1 + 2 * tan * (1 - Math.sin(phi)) ** 2 * k;
  const load = horizontal / (vertical + cohesionForce / tan);
  const iq = Math.max(1 - 0.5 * load, 0) ** 5;
  return {
    bearing: { nc, nq, ngamma: 1.5 * (nq - 1) * tan },
    shape: { sc: 1 + ratio * (nq / nc), sq: 1 + ratio * tan, sgamma: 1 - 0.4 * ratio },
    depth: { dc: dq - (1 - dq) / (nc * tan), dq, dgamma: 1 },
    inclination: {
      ic: horizontal === 0 ? 1 : Math.max(iq - (1 - iq) / (nc * tan), 0),
      iq,
      igamma: Math.max(1 - 0.7 * load, 0) ** 5,
    },
  };
}

const unitChecks = [
  {
    field: 'vertical_load_kn / (width_b_m × length_l_m)', unit: 'kPa', low: 1, high: 1000,
    value: args => args.vertical_load_kn / (args.width_b_m * args.length_l_m),
    basis: '1 kPa is the weight of 13 mm of steel plate, and 1,000 kPa is above what seabed soils carry under a mat',
    hint: 'vertical_load_kn is in kN: a load in N must be divided by 1000, in MN multiplied by 1000 and in tonnes-force multiplied by 9.81.',
  },
  {
    field: 'undrained_shear_strength_kpa', unit: 'kPa', low: 0.5, high: 500,
    basis: 'very soft seabed clay has about 1 to 5 kPa and hard clay 200 to 400 kPa',
    hint: 'A strength in MPa must be multiplied by 1000 and in psf divided by 20.9.',
  },
];

function compute(args) {
  const vertical = args.vertical_load_kn;
  const horizontal = args.horizontal_load_kn || 0;
  const axis = args.eccentricity_axis || 'B';
  const undrained = args.condition === 'undrained';
  const cohesion = undrained ? args.undrained_shear_strength_kpa : args.effective_cohesion_kpa || 0;

  const eccentricity = Math.abs(args.moment_knm || 0) / vertical;
  const bEff = args.width_b_m - (axis === 'B' ? 2 * eccentricity : 0);
  const lEff = args.length_l_m - (axis === 'L' ? 2 * eccentricity : 0);
  if (bEff <= 0 || lEff <= 0) {
    throw new RefusedInput('The load eccentricity (moment_knm divided by vertical_load_kn) must be less than half the plan dimension '
      + 'along eccentricity_axis. Otherwise the foundation overturns');
  }
  const area = bEff * lEff;
  const shorter = Math.min(bEff, lEff);
  const ratio = shorter / Math.max(bEff, lEff);
  const k = Math.min(args.embedment_depth_m / shorter, 1);

  const phi = undrained ? 0 : radians(args.friction_angle_deg);
  const delta = args.interface_friction_angle_deg === undefined ? phi : radians(args.interface_friction_angle_deg);
  const sliding = undrained ? cohesion * area : vertical * Math.tan(delta) + cohesion * area;
  const factors = undrained
    ? undrainedFactors(ratio, k, horizontal / (area * cohesion))
    : drainedFactors(phi, ratio, k, horizontal, vertical, area * cohesion);
  const slides = exceeds(horizontal, sliding);
  if (slides) factors.inclination = { ic: 0, iq: 0, igamma: 0 };

  const { bearing, shape, depth, inclination } = factors;
  const gamma = args.submerged_unit_weight_kn_m3;
  const pressure = cohesion * bearing.nc * shape.sc * depth.dc * inclination.ic
    + gamma * args.embedment_depth_m * bearing.nq * shape.sq * depth.dq * inclination.iq
    + 0.5 * gamma * shorter * bearing.ngamma * shape.sgamma * depth.dgamma * inclination.igamma;
  const capacity = pressure * area;
  const bearingUtilisation = capacity > 0 ? vertical / capacity : null;
  const slidingUtilisation = horizontal / sliding;
  const numbers = [pressure, capacity, sliding, bearingUtilisation, slidingUtilisation];
  if (!numbers.every(v => v === null || Number.isFinite(v)) || (!slides && !(capacity > 0))) {
    throw new RefusedInput('The bearing capacity falls outside the numeric range of this screen');
  }

  const warnings = [];
  if (slides) {
    warnings.push('The horizontal load exceeds the sliding resistance of the base. The base slides, so the bearing capacity is '
      + 'given as zero and the bearing utilisation as null.');
  } else if (exceeds(bearingUtilisation, 1)) {
    warnings.push('The vertical load exceeds the ultimate bearing capacity.');
  }
  if (exceeds(args.embedment_depth_m, shorter)) {
    warnings.push('The embedment exceeds the shorter effective plan dimension. The depth factors are held at their value for a ratio of 1.');
  }
  return {
    result: {
      vertical_capacity_kn: capacity,
      bearing_utilisation: bearingUtilisation,
      sliding_capacity_kn: sliding,
      sliding_utilisation: slidingUtilisation,
      governing_check: slides || slidingUtilisation > bearingUtilisation ? 'sliding' : 'bearing',
      ultimate_bearing_pressure_kpa: pressure,
      effective_width_m: bEff,
      effective_length_m: lEff,
      effective_area_m2: area,
      bearing_factors: bearing,
      shape_factors: shape,
      depth_factors: depth,
      inclination_factors: inclination,
    },
    method: "q = c Nc sc dc ic + p0' Nq sq dq iq + 0.5 γ' B' Nγ sγ dγ iγ on the effective area A' = B' L', where the dimension along the "
      + 'eccentricity is reduced by 2 M / V. Nq = exp(π tan φ) tan²(45° + φ/2), Nc = (Nq - 1) / tan φ (2 + π for undrained), '
      + "Nγ = 1.5 (Nq - 1) tan φ. Sliding resistance is su A' (undrained) or V tan δ + c' A' (drained). "
      + 'Utilisation is the load divided by the ultimate capacity.',
    references: [
      'Brinch Hansen J. (1970), A revised and extended formula for bearing capacity (as implemented by digitalmodel mudmat_bearing_capacity)',
      'DNV-RP-C212, Offshore soil mechanics and geotechnical engineering (as cited by digitalmodel)',
    ],
    citations: [{
      code_id: 'dnv-rp-c212', publisher: 'DNV', revision: null, section: null,
      note: 'Cited by digitalmodel without an edition or clause. The factors are the Brinch Hansen (1970) forms listed in the method.',
    }],
    assumptions: [
      'One uniform soil with one strength. Strength that increases with depth and layered soil are not modelled.',
      'The undrained inclination factor is applied as a product, ic = 0.5 + 0.5 sqrt(1 - H / (A\' su)). Brinch Hansen (1970) writes it as a sum.',
      'The vertical capacity is the value available while the horizontal load and moment act.',
      'Side friction, skirts and suction under the base are ignored.',
    ],
    validity_range: [
      'Capacities are ultimate and unfactored. No safety or material factor is applied, so a utilisation below 1 is not an acceptance.',
      'Rigid rectangular base on a level seabed, moment about one axis, embedment up to the shorter effective dimension.',
      'Settlement, cyclic loading, punch-through and scour are outside this screen.',
      'Tool limits are 0.1 to 100 m plan dimensions, 0 to 20 m embedment, 1 to 15 kN/m3 unit weight, 0.1 to 1000 kPa su and 1 to 45 degrees friction angle.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'mudmat_bearing_capacity',
  title: 'Mudmat bearing capacity and sliding (Brinch Hansen)',
  description:
    'Screen the ultimate, unfactored bearing capacity of a rectangular mudmat under vertical load, horizontal load and moment with the Brinch Hansen (1970) '
    + 'factors and an effective area, for undrained or drained soil. Returns vertical and sliding capacity in kN, both utilisations, the governing check and '
    + 'the factors used. No safety factor is applied. Layered soil, skirts and settlement are not covered. '
    + 'Supply plan dimensions and embedment in m, submerged soil unit weight in kN/m3, loads in kN and kNm, and shear '
    + 'strength in kPa or friction angle in degrees. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.geotechnical.mudmat.mudmat_bearing_capacity'],
  source: 'mcp-server/tools/mudmat-bearing-capacity.js',
  links: {},
  // Issue #374: no record shows the cited clause checked against an edition.
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  example: {
    width_b_m: 4, length_l_m: 8, embedment_depth_m: 0.5, condition: 'undrained', submerged_unit_weight_kn_m3: 6,
    undrained_shear_strength_kpa: 10, vertical_load_kn: 800, horizontal_load_kn: 100, moment_knm: 200,
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    instructions: {
      text: 'Brinch Hansen mudmat bearing capacity and sliding resistance',
    },
    label: {
      text: 'mudmat bearing capacity',
      intro: 'estimate mudmat bearing capacity',
    },
    page: {
      summary:
        'Ultimate, unfactored vertical and sliding capacity in kN of a rectangular mudmat under '
        + 'vertical load, horizontal load and moment, for undrained or drained soil. Reports both '
        + 'utilisations, the governing check and the factors used. Layered soil, skirts and settlement '
        + 'are not covered.',
      basis: 'Brinch Hansen (1970) with an effective area, as implemented by digitalmodel',
      example:
        'A 4 m by 8 m mudmat sits 0.5 m deep in clay with an undrained shear strength of 10 kPa and a '
        + 'submerged unit weight of 6 kN/m³. It carries 800 kN vertical load, 100 kN horizontal load at '
        + 'the base and a 200 kNm moment across the width. What are the bearing and sliding capacities, '
        + 'and which check governs?',
    },
  },
};
