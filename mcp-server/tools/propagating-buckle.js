'use strict';

// Port of digitalmodel.subsea.pipeline.pipeline_pressure.api_propagating_buckle_pressure,
// api_transition_water_depth, api_arrestor_limit and api_water_pressure. Gravity is fixed at the
// digitalmodel default of 9.81 m/s2.
const { SITE, RefusedInput } = require('./common');
const { exceeds } = require('../limits');
const { PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, WATER_DEPTH, kilometreNote } = require('../unit-check');

const G = 9.81;
// Propagating buckle design factor of API RP 1111 (2009) Equation (18).
const ARRESTOR_FACTOR = 0.8;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outside_diameter_m', 'wall_thickness_m', 'smys_mpa'],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.01, maximum: 5, description: 'Steel pipe outside diameter D [m]' },
    wall_thickness_m: { type: 'number', minimum: 0.001, maximum: 0.25, description: 'Wall thickness t [m], less than half D' },
    smys_mpa: { type: 'number', minimum: 1, maximum: 2000, description: 'Specified minimum yield strength [MPa]' },
    water_depth_m: {
      type: 'number', minimum: 0, maximum: 4000,
      description: 'Optional water depth [m]. When given, the result adds the hydrostatic pressure at that depth and compares it with the arrestor limit and with p_p',
    },
    seawater_density_kg_m3: {
      type: 'number', minimum: 1000, maximum: 1100,
      description: 'Seawater density [kg/m3]. Default 1025',
    },
  },
};

function crossCheck(args) {
  if (args.outside_diameter_m <= 2 * args.wall_thickness_m) {
    return 'outside_diameter_m must exceed twice wall_thickness_m';
  }
  return null;
}

const unitChecks = [PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, { field: 'water_depth_m', ...WATER_DEPTH },
  kilometreNote('water_depth_m', compute, ['depth_exceeds_arrestor_limit', false])];

function compute(args) {
  const { outside_diameter_m: d, wall_thickness_m: t, smys_mpa: smys } = args;
  const rho = args.seawater_density_kg_m3 === undefined ? 1025 : args.seawater_density_kg_m3;
  const pp = 24.0 * smys * (t / d) ** 2.4;
  const transition = pp * 1.0e6 / (rho * G);
  const arrestorPressure = ARRESTOR_FACTOR * pp;
  const arrestorDepth = arrestorPressure * 1.0e6 / (rho * G);
  const warnings = [];
  const result = {
    arrestor_design_factor: ARRESTOR_FACTOR,
    arrestor_pressure_limit_mpa: arrestorPressure,
    arrestor_water_depth_limit_m: arrestorDepth,
    propagating_buckle_pressure_mpa: pp,
    transition_water_depth_m: transition,
    d_over_t: d / t,
  };
  if (args.water_depth_m !== undefined) {
    const depth = args.water_depth_m;
    const pw = depth <= 0 ? 0.0 : rho * G * depth / 1.0e6;
    result.external_pressure_mpa = pw;
    result.external_to_arrestor_limit_ratio = pw / arrestorPressure;
    result.depth_exceeds_arrestor_limit = exceeds(depth, arrestorDepth);
    result.external_to_propagating_ratio = pw / pp;
    result.depth_exceeds_transition = exceeds(depth, transition);
    if (result.depth_exceeds_arrestor_limit && !result.depth_exceeds_transition) {
      warnings.push('The water depth is above the arrestor depth limit (0.80 p_p) although it is below the unfactored transition depth. '
        + 'Use the arrestor limit to decide on buckle arrestors.');
    }
  }
  const numbers = Object.values(result).filter(v => typeof v === 'number');
  if (!numbers.every(Number.isFinite) || pp <= 0) {
    throw new RefusedInput('D/t or propagating buckle pressure falls outside the numeric range of this screen');
  }
  return {
    result,
    method: 'Propagating buckle pressure p_p = 24 SMYS (t/D)^2.4. Arrestor limit = 0.80 p_p, and its water depth 0.80 p_p / (ρ g). '
      + 'Unfactored transition water depth h = p_p / (ρ g) '
      + 'with g = 9.81 m/s2. With a water depth, external pressure p_e = ρ g h and the ratios p_e / (0.80 p_p) and p_e / p_p.',
    references: ['API RP 1111 Section 4.3.2 as implemented by digitalmodel api_propagating_buckle_pressure '
      + 'and api_transition_water_depth',
    'API RP 1111 (2009) Section 4.3.2.3, Equation (18) (arrestor limit, factor 0.80), as implemented by digitalmodel api_arrestor_limit'],
    citations: [{
      code_id: 'api-rp-1111', publisher: 'API', revision: '2009', section: '4.3.2.3, equation (18)',
      note: 'Propagation pressure and the factor 0.80 checked against the 2009 edition. Later editions were not checked.',
    }],
    assumptions: [
      'The pipe is empty: internal pressure is zero, so the full hydrostatic pressure acts across the wall.',
      'The arrestor limit is the design limit: arrestors come into question from 0.80 p_p (Equation (18)). '
        + 'The transition depth has no design factor: it is the depth at which hydrostatic pressure equals p_p, and is not a design limit.',
      'The calculation uses the supplied dimensions and strength without deductions for tolerance or corrosion.',
    ],
    validity_range: [
      'Steel pipe with D > 2t. This screen gives the pressure at which a buckle, once started, can propagate. '
        + 'It gives the pressure and depth from which arrestors come into question. It does not give the collapse (initiation) pressure, '
        + 'the distance between arrestors or the arrestor design.',
      'Tool limits are 0.01 to 5 m outside diameter, 0.001 to 0.25 m wall thickness, 1 to 2000 MPa SMYS, '
        + '0 to 4000 m water depth and 1000 to 1100 kg/m3 seawater density.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'propagating_buckle',
  title: 'Propagating buckle pressure (API RP 1111)',
  description:
    'Screen the unfactored propagating buckle pressure p_p of steel pipe in MPa using the digitalmodel implementation of '
    + 'API RP 1111 Section 4.3.2, p_p = 24 SMYS (t/D)^2.4, and the arrestor limit: the pressure 0.80 p_p and the water depth from '
    + 'which buckle arrestors come into question. Also returns the transition depth at which hydrostatic pressure equals p_p. No design factor is applied '
    + 'to p_p or the transition depth, so quote the arrestor limit as the design limit. '
    + 'With a water depth, also compares the external pressure with both. '
    + 'Supply diameter and wall thickness in m and SMYS in MPa. Water depth in m is optional. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'depth_exceeds_arrestor_limit', pass: false }, { field: 'depth_exceeds_transition', pass: false }],
  portedFrom: [
    'digitalmodel.subsea.pipeline.pipeline_pressure.api_propagating_buckle_pressure',
    'digitalmodel.subsea.pipeline.pipeline_pressure.api_transition_water_depth',
    'digitalmodel.subsea.pipeline.pipeline_pressure.api_arrestor_limit',
    'digitalmodel.subsea.pipeline.pipeline_pressure.api_water_pressure',
  ],
  source: 'mcp-server/tools/propagating-buckle.js',
  links: { related_demo: `${SITE}/demos/wall-thickness.html` },
  // Issue #374 record: review_basis in tests/js/fixtures/mcp-golden/propagating_buckle.json.
  // Section 4.3.2.3 was read in the 2009 edition.
  editionBasis: require('./common').followsEdition('API RP 1111', '2009'),
  example: { outside_diameter_m: 0.32385, wall_thickness_m: 0.0127, smys_mpa: 448.16, water_depth_m: 600 },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 15,
    instructions: {
      rank: 9,
      text: 'unfactored propagating buckle pressure and transition water depth',
    },
    label: {
      rank: 9,
      text: 'propagating buckle',
    },
    page: {
      rank: 8,
      summary:
        'Unfactored propagating buckle pressure in MPa, p<sub>p</sub> = 24 SMYS (t/D)<sup>2.4</sup>, '
        + 'and the arrestor limit: 0.80 p<sub>p</sub> and the water depth from which buckle arrestors come '
        + 'into question. The transition depth, where hydrostatic pressure on an empty pipe equals p<sub>p</sub>, is '
        + 'given separately. No design factor is applied to it. With a water depth, the result compares the '
        + 'external pressure with both.',
      basis: 'API RP 1111 Section 4.3.2 as implemented by digitalmodel',
      example:
        'For an empty steel pipe with an outside diameter of 0.32385 m, a wall thickness of 0.0127 m '
        + 'and SMYS of 448.16 MPa, what is the unfactored propagating buckle pressure in MPa? From what '
        + 'water depth do buckle arrestors come into question, and how does 600 m of water compare?',
    },
  },
};
