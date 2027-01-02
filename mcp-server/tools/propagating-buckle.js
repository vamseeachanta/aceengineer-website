'use strict';

// Port of digitalmodel.subsea.pipeline.pipeline_pressure.api_propagating_buckle_pressure,
// api_transition_water_depth, api_arrestor_limit and api_water_pressure. Gravity is fixed at the
// digitalmodel default of 9.81 m/s2.
const { SITE, RefusedInput } = require('./common');
const { validate } = require('../validate');
const { atLeast, exceeds } = require('../limits');
const { PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, WATER_DEPTH, kilometreNote } = require('../unit-check');

const G = 9.81;
const collapse = require('./pipe-collapse');
// Propagating buckle design factor of API RP 1111 (2009) Equation (18).
const ARRESTOR_FACTOR = 0.8;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outside_diameter_m', 'wall_thickness_m', 'smys_mpa'],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.01, maximum: 5, description: '[m]' },
    wall_thickness_m: { type: 'number', minimum: 0.001, maximum: 0.25, description: 't < D/2 [m]' },
    smys_mpa: { type: 'number', minimum: 1, maximum: 2000, description: '[MPa]' },
    water_depth_m: {
      type: 'number', minimum: 0, maximum: 4000,
      description: '[m]',
    },
    seawater_density_kg_m3: {
      type: 'number', minimum: 1000, maximum: 1100,
      description: 'Default 1025 [kg/m3]',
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

// Accept finite JSON numbers within inputSchema's ranges, with D > 2t.
// Depth and density may be omitted. Direct calls use the same checks as the server.
function compute(args) {
  const problem = validate(inputSchema, args) || crossCheck(args);
  if (problem) throw new RefusedInput(problem);
  const { outside_diameter_m: d, wall_thickness_m: t, smys_mpa: smys } = args;
  const rho = args.seawater_density_kg_m3 === undefined ? 1025 : args.seawater_density_kg_m3;
  const pp = 24.0 * smys * (t / d) ** 2.4;
  const transition = pp * 1.0e6 / (rho * G);
  const arrestorPressure = ARRESTOR_FACTOR * pp;
  const arrestorDepth = arrestorPressure * 1.0e6 / (rho * G);
  const warnings = [];
  const pc = collapse.pressures(d, t, smys).collapse_pressure_mpa;
  if (pp >= pc) {
    warnings.push('The propagation formula is extrapolated. Propagation pressure reaches or exceeds the unfactored collapse pressure for steel (E = 207000 MPa, ν = 0.3).');
  }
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
    // Equality in Equation (18) is assumed. Follow digitalmodel api_propagating_buckle_check
    // at the limit (within 1e-9 relative) and keep the field name for callers (#515).
    result.depth_exceeds_arrestor_limit = atLeast(depth, arrestorDepth);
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
      note: 'Propagation pressure and the factor 0.80 checked against the 2009 edition. Equality in Equation (18) is assumed. Later editions were not checked.',
    }],
    assumptions: [
      'The pipe is empty: internal pressure is zero, so the full hydrostatic pressure acts across the wall.',
      'Equality in Equation (18) is assumed. Following digitalmodel, depth_exceeds_arrestor_limit is true '
        + 'at or above the arrestor depth limit corresponding to 0.80 p_p. '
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
  description: 'Unfactored propagating buckle pressure (MPa), API RP 1111 Section 4.3.2. No design factor. Design at 80% for arrestors.',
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
  // Issue #374 record: review_basis in the mcp-golden fixture propagating_buckle.json.
  // Section 4.3.2.3 was read in the 2009 edition.
  editionBasis: require('./common').followsEdition('API RP 1111', '2009'),
  example: { outside_diameter_m: 0.32385, wall_thickness_m: 0.0127, smys_mpa: 448.16, water_depth_m: 600 },
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand check in the review basis of the golden case (issue #374), X65, D/t = 25.5: p_p = 24 x 448.16 x 25.5^-2.4 '
        + '= 4.528 MPa, transition depth 450.36 m; arrestor limit 0.80 x 4.528 = 3.623 MPa and 360.3 m. Coefficient 24, exponent 2.4 and '
        + 'factor 0.80 were read in API RP 1111 (2009) Section 4.3.2.3, Equation (18). No published worked example is pinned.',
    },
    known_limits: [
      'Empty pipe: internal pressure is taken as zero, so with contents the net external pressure is lower than the one used here.',
      'No deduction for wall tolerance or corrosion: a thinner wall gives a lower propagation pressure than this result.',
      'The collapse (initiation) pressure, the spacing of arrestors and the arrestor design are not given.',
      'Later editions of API RP 1111 than 2009 were not checked.',
    ],
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 15,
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
