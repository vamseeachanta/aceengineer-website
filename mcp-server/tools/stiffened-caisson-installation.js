'use strict';

// Suction caisson installation in clay with inside ring stiffeners: outside and inside wall shear, stiffener
// bearing, tip resistance, required and allowable underpressure and soil plug heave. Port of
// digitalmodel.geotechnical.suction_caisson_installation.stiffened_caisson_installation (#8264, part of
// digitalmodel#7318), with the same order of arithmetic.
const { atMost } = require('../limits');
const { listSchema } = require('./common');

const REFERENCES = [
  'DNV-RP-E303 (October 2005) Appendix A, Eq. (A-1): wall shear alpha su,DSS on the outside and inside wall plus tip bearing (Nc su,tip + gamma\' z) Atip',
  'DNV-RP-E303 (October 2005) Appendix A, Section A2.2: inside stiffeners, inside wall shear by trapped water or clay and stiffener bearing Nc su Aring',
  'DNV-RP-E303 (October 2005) Appendix A, Eq. (A-2) and (A-3): necessary (Qtot - W\') / Ain and allowable Nc (2/3) su,tip + Qinside / Ain underpressure',
  'DNV-RP-E303 (October 2005) Appendix A, Section A2.4: plug heave from the skirt and stiffener volumes, 50 % of the self-weight penetration volume',
];

// A2.2: stiffeners closer than about 10 stiffener widths may interact.
const INTERACTION_WIDTHS = 10.0;

const kpa = { type: 'number', minimum: 0, maximum: 1000, description: '[kPa]' };
const grad = { type: 'number', minimum: 0, maximum: 100, description: '[kPa/m]' };
const nc = { type: 'number', exclusiveMinimum: 0, maximum: 20, description: '[-]' };
const depth = { type: 'number', minimum: 0, maximum: 100, description: '[m]' };
const len = { type: 'number', exclusiveMinimum: 0, maximum: 100, description: '[m]' };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['diameter_m', 'wall_thickness_m', 'penetration_m', 'su_dss_0_kpa', 'su_dss_k_kpa_m', 'su_av_0_kpa',
    'su_av_k_kpa_m', 'alpha', 'nc_tip', 'nc_heave', 'gamma_kn_m3', 'weight_kn', 'ring_heights_m', 'ring_width_m',
    'ring_height_m', 'nc_ring', 'plug_stand_m'],
  properties: {
    diameter_m: { type: 'number', minimum: 0.5, maximum: 50, description: '[m]' },
    wall_thickness_m: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: '[m]' },
    penetration_m: len,
    su_dss_0_kpa: kpa,
    su_dss_k_kpa_m: grad,
    su_av_0_kpa: kpa,
    su_av_k_kpa_m: grad,
    alpha: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: '[-]' },
    nc_tip: nc,
    nc_heave: { type: 'number', minimum: 6.2, maximum: 9, description: '[-]' },
    gamma_kn_m3: { type: 'number', minimum: 0, maximum: 15, description: '[kN/m3]' },
    weight_kn: { type: 'number', minimum: 0, maximum: 1e6, description: '[kN]' },
    ring_heights_m: { type: 'array', maxItems: 10, items: len, description: 'Above tip [m]' },
    ring_width_m: { type: 'number', exclusiveMinimum: 0, maximum: 5, description: '[m]' },
    ring_height_m: { type: 'number', minimum: 0, maximum: 5, description: '[m]' },
    nc_ring: nc,
    plug_stand_m: depth,
    su_r_kpa: kpa,
    self_weight_depth_m: depth,
  },
};

// math.isclose(a, b, rel_tol=1e-9) of the engine.
const isClose = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));

function layout(a) {
  const heights = [...a.ring_heights_m].sort((x, y) => x - y);
  const z = a.penetration_m;
  const embedded = heights.filter(h => h < z && !isClose(h, z));
  return { heights, embedded };
}

function crossCheck(a) {
  const inner = a.diameter_m - 2.0 * a.wall_thickness_m;
  if (!(inner > 0 && Math.abs(inner) > 1e-9 * a.diameter_m)) return 'wall_thickness_m must be less than half of diameter_m';
  if (a.self_weight_depth_m !== undefined && a.self_weight_depth_m > a.penetration_m && !isClose(a.self_weight_depth_m, a.penetration_m)) {
    return 'self_weight_depth_m must be at most penetration_m';
  }
  const { heights, embedded } = layout(a);
  for (let i = 1; i < heights.length; i += 1) {
    if (isClose(heights[i], heights[i - 1])) return 'ring_heights_m must not repeat a height';
  }
  const ringInner = inner - 2.0 * a.ring_width_m;
  if (heights.length && !(ringInner > 0 && Math.abs(ringInner) > 1e-9 * a.diameter_m)) {
    return 'ring_width_m must be less than half the inside diameter';
  }
  if (embedded.length > 1) {
    const water = new Set(embedded.slice(1).map((h, i) => a.plug_stand_m > h - embedded[i]));
    if (water.size > 1) {
      return 'ring_heights_m spacings with plug_stand_m give water in one compartment and clay in another; mixed compartment conditions are not modelled';
    }
    if (!water.has(true) && a.su_r_kpa === undefined) {
      return 'su_r_kpa is needed when clay is trapped between stiffeners';
    }
  }
  return null;
}

const unitChecks = [
  {
    field: 'su_dss_0_kpa + 10 su_dss_k_kpa_m', unit: 'kPa', low: 0.5, high: 300,
    value: a => a.su_dss_0_kpa + 10 * a.su_dss_k_kpa_m,
    basis: 'soft to firm seabed clay over a caisson skirt has about 1 to 100 kPa at 10 m',
    hint: 'A strength in MPa must be multiplied by 1000 and in psf divided by 20.9.',
  },
  {
    field: 'wall_thickness_m / diameter_m', unit: '—', low: 0.001, high: 0.05,
    value: a => a.wall_thickness_m / a.diameter_m,
    basis: 'steel skirts are about D/200 to D/100 thick',
    hint: 'wall_thickness_m is in metres: a thickness in mm must be divided by 1000.',
  },
];

// alpha * integral of su_DSS = su0 + k depth over [top, bottom], times the perimeter.
function wallShear(perimeter, alpha, su0, k, top, bottom) {
  const length = bottom - top;
  if (length <= 0.0) return 0.0;
  return perimeter * alpha * length * (su0 + k * 0.5 * (top + bottom));
}

function compute(a) {
  const d = a.diameter_m;
  const t = a.wall_thickness_m;
  const z = a.penetration_m;
  const sd0 = a.su_dss_0_kpa;
  const sdk = a.su_dss_k_kpa_m;
  const alpha = a.alpha;
  const w = a.ring_width_m;
  const stand = a.plug_stand_m;
  const zSw = Math.min(a.self_weight_depth_m || 0, z);
  const { heights, embedded } = layout(a);
  const inner = d - 2.0 * t;
  const ringInner = inner - 2.0 * w;
  const suAv = depth => a.su_av_0_kpa + a.su_av_k_kpa_m * depth;

  const aTip = Math.PI / 4.0 * (d * d - inner * inner);
  const aIn = Math.PI / 4.0 * inner * inner;
  const aRing = heights.length ? Math.PI / 4.0 * (inner * inner - ringInner * ringInner) : 0.0;
  const warnings = [];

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
    if (embedded.length === 1) {
      condition = 'gap above first stiffener to plug return depth';
      inside = below + wallShear(pIn, alpha, sd0, sdk, Math.min(stand, firstDepth), firstDepth);
    } else if (stand > embedded[1] - embedded[0]) {
      condition = 'water trapped between stiffeners';
      inside = below;
    } else {
      condition = 'clay trapped between stiffeners';
      inside = below + pIn * firstDepth * a.su_r_kpa;
      bearingHeights = embedded.slice(0, 1);
    }
    if (embedded.slice(1).some((h, i) => h - embedded[i] < INTERACTION_WIDTHS * w)) {
      warnings.push('Stiffeners closer than about 10 times the stiffener width may interact; resistance may be less than the sum (A2.2).');
    }
  }

  let bearing = 0;
  for (const h of bearingHeights) bearing += a.nc_ring * suAv(z - h) * aRing;
  const tip = (a.nc_tip * suAv(z) + a.gamma_kn_m3 * z) * aTip;
  const total = outside + inside + bearing + tip;
  const required = (total - a.weight_kn) / aIn;
  const allowable = a.nc_heave * (2.0 / 3.0) * suAv(z) + inside / aIn;
  const within = atMost(required, allowable);
  const heave = (aTip * (z - 0.5 * zSw) + aRing * a.ring_height_m * embedded.length) / aIn;

  if (!within) warnings.push('The necessary underpressure exceeds the allowable underpressure (A-3): plug heave failure before full penetration.');
  if (required <= 0) warnings.push('The submerged weight alone penetrates the skirt to this depth: no underpressure is needed.');
  warnings.push('Inside stiffeners only: plug stand depth and stiffener Nc are inputs; thixotropy (A3.1), cavitation and wall buckling are not checked.');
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
    },
    method: 'DNV-RP-E303 (October 2005) Appendix A for a cylindrical skirt with inside ring stiffeners in clay with linear '
      + 'strength profiles: outside wall shear alpha su,DSS over the full depth; inside wall shear by Section A2.2 (as outside '
      + 'below the first stiffener; above it zero to the plug return depth for one stiffener, zero with water trapped or the '
      + 'remoulded strength with clay trapped for more); stiffener bearing Nc su,av times the ring area; Eq. (A-2) necessary '
      + 'and Eq. (A-3) allowable underpressure with the inside shear above; Section A2.4 heave with the stiffener volume.',
    references: [...REFERENCES],
    citations: [{
      code_id: 'DNV-RP-E303', publisher: 'DNV', revision: 'October 2005',
      section: 'Appendix A, Eq. (A-1) to (A-3), Sections A2.2 and A2.4',
      note: 'Equation and section numbers only, as ported by digitalmodel geotechnical.suction_caisson_installation (#8264).',
    }],
    assumptions: [
      'Strengths are linear in depth below the mudline: su,DSS for wall shear and su,av (mean of compression, extension and DSS) '
        + 'at the tip and at each stiffener. Stiffener heights are measured up from the skirt tip.',
      'Plug stand depth and the stiffener bearing factor are the caller\'s inputs: A2.2 derives the first from special tests and '
        + 'gives no number for the second. Water is trapped when the plug stands deeper than every stiffener spacing.',
      'Stiffener bearing is not counted in the allowable underpressure (A-3); extra heave from a standing plug is not included.',
    ],
    validity_range: [
      'Clay only, inside ring stiffeners of one size; outside stiffeners (A2.3) are not modelled, the RP recommends not to use them.',
      'Screening at one penetration depth; holding capacity (Section 4) is not computed.',
    ],
    warnings,
  };
}

// The engine's hand case (digitalmodel test_suction_caisson_stiffeners_7318): Q = 689.5953125 pi = 2166.428 kN,
// required (Q - 500) / 6.125625 pi = 86.594 kPa, allowable 150 + 277.2 / 6.125625 = 195.252 kPa.
const EXAMPLE = {
  diameter_m: 5, wall_thickness_m: 0.025, penetration_m: 10, su_dss_0_kpa: 5, su_dss_k_kpa_m: 1.5,
  su_av_0_kpa: 5, su_av_k_kpa_m: 2, alpha: 0.5, nc_tip: 7.5, nc_heave: 9, gamma_kn_m3: 6, weight_kn: 500,
  ring_heights_m: [3], ring_width_m: 0.1, ring_height_m: 0.02, nc_ring: 7.5, plug_stand_m: 2,
};

module.exports = {
  name: 'stiffened_caisson_installation',
  title: 'Stiffened suction caisson installation in clay (DNV-RP-E303)',
  description: 'Suction caisson with inside ring stiffeners, clay, DNV-RP-E303 A2.2.',
  inputSchema,
  listSchema: listSchema(inputSchema, { k: kpa, g: grad, n: nc, d: depth, l: len }),
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'within_allowable', pass: true }],
  portedFrom: ['digitalmodel.geotechnical.suction_caisson_installation.stiffened_caisson_installation'],
  source: 'mcp-server/tools/stiffened-caisson-installation.js',
  links: {},
  example: EXAMPLE,
  // DNV-RP-E303 October 2005 was read; no publisher page records a later edition, so it is not established here.
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  catalog: {
    label: { text: 'stiffened suction caisson installation', intro: 'check the underpressure for a suction anchor with inside stiffeners' },
    page: {
      summary: 'Penetration resistance of a suction caisson skirt with inside ring stiffeners in clay, the underpressure needed to '
        + 'reach the target depth, the allowable underpressure against plug heave and the heave inside the skirt, to DNV-RP-E303 '
        + '(2005) Appendix A, Sections A2.2 and A2.4.',
      basis: 'DNV-RP-E303 (October 2005) Appendix A, as ported by digitalmodel',
      example: 'A 5 m suction anchor with a 0.025 m skirt and one inside ring stiffener 0.1 m wide and 0.02 m high, 3 m above the '
        + 'tip, is pushed 10 m into clay with DSS strength 5 + 1.5 z kPa and average strength 5 + 2 z kPa. With alpha 0.5, Nc 7.5 at '
        + 'the tip and stiffener, Nc 9 for heave, gamma\' 6 kN/m3, 500 kN submerged weight and the plug standing 2 m above the '
        + 'stiffener, what underpressure is needed and is it below the allowable value?',
    },
  },
};
