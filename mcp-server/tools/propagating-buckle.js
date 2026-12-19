'use strict';

// Port of digitalmodel.subsea.pipeline.pipeline_pressure.api_propagating_buckle_pressure
// and api_transition_water_depth. Keep the operation order used by Python.
const { SITE, RefusedInput } = require('./common');

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outside_diameter_m', 'wall_thickness_m', 'smys_mpa', 'seawater_density_kg_m3', 'gravity_m_s2'],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.01, maximum: 5, description: 'Steel pipe outside diameter D [m]' },
    wall_thickness_m: { type: 'number', minimum: 0.001, maximum: 0.25, description: 'Wall thickness t [m], less than half D' },
    smys_mpa: {
      type: 'number', minimum: 1, maximum: 2000,
      description: 'Specified minimum yield strength at the pipe temperature [MPa]',
    },
    seawater_density_kg_m3: {
      type: 'number', minimum: 900, maximum: 1200, description: 'Seawater density ρ, for example 1025 [kg/m3]',
    },
    gravity_m_s2: {
      type: 'number', minimum: 9.7, maximum: 10, description: 'Gravitational acceleration g, for example 9.81 [m/s2]',
    },
  },
};

function crossCheck(args) {
  if (args.outside_diameter_m <= 2 * args.wall_thickness_m) {
    return 'outside_diameter_m must exceed twice wall_thickness_m';
  }
  return null;
}

function compute(args) {
  const {
    outside_diameter_m: d, wall_thickness_m: t, smys_mpa: smys, seawater_density_kg_m3: rho, gravity_m_s2: g,
  } = args;
  const pp = 24 * smys * (t / d) ** 2.4;
  const result = {
    propagating_buckle_pressure_mpa: pp,
    transition_water_depth_m: pp * 1e6 / (rho * g),
    d_over_t: d / t,
  };
  if (!Object.values(result).every(Number.isFinite) || pp <= 0) {
    throw new RefusedInput('D/t or propagating buckle pressure falls outside the numeric range of this screen');
  }
  return {
    result,
    method: 'p_p = 24 SMYS (t/D)^2.4. The transition water depth is the depth where hydrostatic pressure equals p_p, '
      + 'h = p_p / (ρ g).',
    references: [
      'API RP 1111 Section 4.3.2 (propagating buckle pressure, as implemented by digitalmodel api_propagating_buckle_pressure)',
    ],
    citations: [{
      code_id: 'api-rp-1111', publisher: 'API', revision: null, section: '4.3.2',
      note: 'Section numbering follows digitalmodel. No edition was checked.',
    }],
    assumptions: [
      'The calculation uses the supplied wall thickness and yield strength without deductions or derating, and applies no design factor.',
      'The transition water depth assumes zero internal pressure and seawater of uniform density.',
    ],
    validity_range: [
      'Steel pipe with D > 2t under external pressure alone. A buckle must already exist to propagate. '
        + 'This screen does not assess collapse, buckle initiation or arrestor design.',
      'Tool limits are 0.01 to 5 m outside diameter, 0.001 to 0.25 m wall thickness, 1 to 2000 MPa SMYS, '
        + '900 to 1200 kg/m3 for ρ and 9.7 to 10 m/s2 for g.',
    ],
    warnings: [
      'Unfactored result. The governing code applies a design factor to p_p, so the depth limit for a pipe '
        + 'without buckle arrestors is shallower than transition_water_depth_m. Apply that factor before deciding.',
    ],
  };
}

module.exports = {
  name: 'propagating_buckle',
  title: 'Propagating buckle pressure and depth (API RP 1111)',
  description:
    'Screen the unfactored propagating buckle pressure of steel pipe in MPa, p_p = 24 SMYS (t/D)^2.4, using the '
    + 'digitalmodel implementation of API RP 1111 Section 4.3.2. Returns D/t and the water depth in m where external '
    + 'pressure reaches p_p, for judging whether buckle arrestors are needed. Assumes zero internal pressure. '
    + 'No design factor is applied. Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: [
    'digitalmodel.subsea.pipeline.pipeline_pressure.api_propagating_buckle_pressure',
    'digitalmodel.subsea.pipeline.pipeline_pressure.api_transition_water_depth',
  ],
  source: 'mcp-server/tools/propagating-buckle.js',
  links: { related_demo: `${SITE}/demos/wall-thickness.html` },
  example: {
    outside_diameter_m: 0.32385, wall_thickness_m: 0.0127, smys_mpa: 448.16, seawater_density_kg_m3: 1025, gravity_m_s2: 9.81,
  },
};
