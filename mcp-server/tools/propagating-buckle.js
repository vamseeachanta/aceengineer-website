'use strict';

// Port of digitalmodel.subsea.pipeline.pipeline_pressure.api_propagating_buckle_pressure,
// api_transition_water_depth and api_water_pressure. Gravity is fixed at the
// digitalmodel default of 9.81 m/s2. No propagation design factor is applied.
const { SITE, RefusedInput } = require('./common');
const { exceeds } = require('../limits');
const { PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, COLLAPSE_DEPTH_M } = require('../unit-check');

const G = 9.81;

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
      description: 'Optional water depth [m]. When given, the result adds the hydrostatic pressure at that depth and its ratio to p_p',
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

const unitChecks = [PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, COLLAPSE_DEPTH_M];

function compute(args) {
  const { outside_diameter_m: d, wall_thickness_m: t, smys_mpa: smys } = args;
  const rho = args.seawater_density_kg_m3 === undefined ? 1025 : args.seawater_density_kg_m3;
  const pp = 24.0 * smys * (t / d) ** 2.4;
  const transition = pp * 1.0e6 / (rho * G);
  const result = {
    propagating_buckle_pressure_mpa: pp,
    transition_water_depth_m: transition,
    d_over_t: d / t,
  };
  if (args.water_depth_m !== undefined) {
    const depth = args.water_depth_m;
    const pw = depth <= 0 ? 0.0 : rho * G * depth / 1.0e6;
    result.external_pressure_mpa = pw;
    result.external_to_propagating_ratio = pw / pp;
    result.depth_exceeds_transition = exceeds(depth, transition);
  }
  const numbers = Object.values(result).filter(v => typeof v === 'number');
  if (!numbers.every(Number.isFinite) || pp <= 0) {
    throw new RefusedInput('D/t or propagating buckle pressure falls outside the numeric range of this screen');
  }
  return {
    result,
    method: 'Propagating buckle pressure p_p = 24 SMYS (t/D)^2.4. Transition water depth h = p_p / (ρ g) '
      + 'with g = 9.81 m/s2. With a water depth, external pressure p_e = ρ g h and the ratio p_e / p_p.',
    references: ['API RP 1111 Section 4.3.2 as implemented by digitalmodel api_propagating_buckle_pressure '
      + 'and api_transition_water_depth'],
    citations: [{
      code_id: 'api-rp-1111', publisher: 'API', revision: '2009', section: '4.3.2.3, equation (18)',
      note: 'Propagation pressure checked against the 2009 edition. Later editions were not checked.',
    }],
    assumptions: [
      'The pipe is empty: internal pressure is zero, so the full hydrostatic pressure acts across the wall.',
      'No propagation design factor is applied to p_p. The transition depth is the depth at which unfactored '
        + 'hydrostatic pressure equals p_p. The arrestor check of Equation (18) '
        + 'applies a factor of 0.80 to p_p, so arrestors can be needed from 0.80 of the transition depth.',
      'The calculation uses the supplied dimensions and strength without deductions for tolerance or corrosion.',
    ],
    validity_range: [
      'Steel pipe with D > 2t. This screen gives the pressure at which a buckle, once started, can propagate. '
        + 'It does not give the collapse (initiation) pressure, the arrestor spacing or the arrestor design.',
      'Tool limits are 0.01 to 5 m outside diameter, 0.001 to 0.25 m wall thickness, 1 to 2000 MPa SMYS, '
        + '0 to 4000 m water depth and 1000 to 1100 kg/m3 seawater density.',
    ],
    warnings: [],
  };
}

module.exports = {
  name: 'propagating_buckle',
  title: 'Propagating buckle pressure (API RP 1111)',
  description:
    'Screen the unfactored propagating buckle pressure p_p of steel pipe in MPa using the digitalmodel implementation of '
    + 'API RP 1111 Section 4.3.2, p_p = 24 SMYS (t/D)^2.4, and the water depth at which hydrostatic pressure equals p_p. '
    + 'With a water depth, also returns the external pressure and its ratio to p_p. No design factor is applied, '
    + 'so the result does not by itself decide arrestor spacing. '
    + 'Supply diameter and wall thickness in m and SMYS in MPa. Water depth in m is optional. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'depth_exceeds_transition', pass: false }],
  portedFrom: [
    'digitalmodel.subsea.pipeline.pipeline_pressure.api_propagating_buckle_pressure',
    'digitalmodel.subsea.pipeline.pipeline_pressure.api_transition_water_depth',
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
        + 'and the water depth at which hydrostatic pressure on an empty pipe equals it. With a water '
        + 'depth, the result adds the external pressure and its ratio to p<sub>p</sub>. No design factor '
        + 'is applied, so the result does not by itself set arrestor spacing.',
      basis: 'API RP 1111 Section 4.3.2 as implemented by digitalmodel',
      example:
        'For an empty steel pipe with an outside diameter of 0.32385 m, a wall thickness of 0.0127 m '
        + 'and SMYS of 448.16 MPa, what is the unfactored propagating buckle pressure in MPa? At what '
        + 'water depth does hydrostatic pressure reach it, and how does 600 m of water compare?',
    },
  },
};
