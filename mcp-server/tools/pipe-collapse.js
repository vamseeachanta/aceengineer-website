'use strict';

// Port of digitalmodel.subsea.pipeline.pipeline_pressure.api_collapse_pressure.
const { SITE, RefusedInput } = require('./common');

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outside_diameter_m', 'wall_thickness_m', 'smys_mpa', 'youngs_modulus_mpa', 'poisson_ratio'],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.01, maximum: 5, description: 'Steel pipe outside diameter D [m]' },
    wall_thickness_m: { type: 'number', minimum: 0.001, maximum: 0.25, description: 'Wall thickness t [m], less than half D' },
    smys_mpa: { type: 'number', minimum: 1, maximum: 2000, description: 'Specified minimum yield strength [MPa]' },
    youngs_modulus_mpa: { type: 'number', minimum: 100000, maximum: 300000, description: "Young's modulus E [MPa]" },
    poisson_ratio: { type: 'number', minimum: 0, exclusiveMaximum: 0.5, description: "Poisson's ratio ν [dimensionless]" },
  },
};

function crossCheck(args) {
  if (args.outside_diameter_m <= 2 * args.wall_thickness_m) {
    return 'outside_diameter_m must exceed twice wall_thickness_m';
  }
  return null;
}

function compute(args) {
  const { outside_diameter_m: d, wall_thickness_m: t, smys_mpa: smys, youngs_modulus_mpa: E, poisson_ratio: nu } = args;
  const tOverD = t / d;
  const py = 2 * smys * tOverD;
  const pe = 2 * E * tOverD ** 3 / (1 - nu ** 2);
  const pc = (py * pe) / Math.sqrt(py ** 2 + pe ** 2);
  const result = {
    collapse_pressure_mpa: pc,
    yield_pressure_mpa: py,
    elastic_collapse_pressure_mpa: pe,
    d_over_t: d / t,
  };
  if (!Object.values(result).every(Number.isFinite) || pc <= 0) {
    throw new RefusedInput('D/t or collapse pressure falls outside the numeric range of this screen');
  }
  return {
    result,
    method: 'Combine yield pressure p_y = 2 SMYS (t/D) and elastic collapse pressure p_e = 2 E (t/D)^3 / (1 - ν^2) '
      + 'to obtain p_c = p_y p_e / sqrt(p_y^2 + p_e^2).',
    references: ['API RP 1111 Equation (10) as implemented by digitalmodel api_collapse_pressure'],
    citations: [{
      code_id: 'api-rp-1111', publisher: 'API', revision: null, section: 'Equation (10)',
      note: 'Equation numbering follows digitalmodel.',
    }],
    assumptions: [
      'The pipe is circular with uniform wall thickness. The calculation excludes ovality and applies no design factor.',
      'The calculation uses the supplied dimensions and material properties without deductions or derating.',
    ],
    validity_range: [
      'Steel pipe with D > 2t under external pressure alone. This screen does not establish allowable pressure or assess combined loads.',
      'Tool limits are 0.01 to 5 m outside diameter, 0.001 to 0.25 m wall thickness, '
        + '1 to 2000 MPa SMYS, 100000 to 300000 MPa for E and 0 <= ν < 0.5.',
    ],
    warnings: [],
  };
}

module.exports = {
  name: 'pipe_collapse',
  title: 'Pipe collapse pressure (API RP 1111)',
  description:
    'Screen the unfactored external collapse pressure of steel pipe in MPa using the digitalmodel implementation of '
    + 'API RP 1111 Equation (10). Returns D/t and the yield and elastic collapse pressures. '
    + 'Excludes ovality and design factors. Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: [
    'digitalmodel.subsea.pipeline.pipeline_pressure.api_collapse_pressure',
    'digitalmodel.subsea.pipeline.pipeline_pressure.api_elastic_collapse_pressure',
  ],
  source: 'mcp-server/tools/pipe-collapse.js',
  links: { related_demo: `${SITE}/demos/wall-thickness.html` },
  // Issue #374: no edition was confirmed on the publisher's page (publisher sites not reachable, 19 Dec 2026).
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  example: { outside_diameter_m: 0.32385, wall_thickness_m: 0.0127, smys_mpa: 448.16, youngs_modulus_mpa: 207000, poisson_ratio: 0.3 },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 11,
    instructions: {
      rank: 8,
      text: 'unfactored pipe collapse pressure without ovality',
    },
    label: {
      rank: 8,
      text: 'collapse',
    },
    page: {
      rank: 7,
      summary:
        'Unfactored external collapse pressure in MPa for circular steel pipe. The result includes the '
        + 'yield and elastic collapse pressures and the diameter-to-wall ratio D/t. The calculation '
        + 'excludes ovality and design factors.',
      basis: 'API RP 1111 Equation (10) as implemented by digitalmodel',
      example:
        'What is the unfactored collapse pressure in MPa for a circular steel pipe with an outside '
        + 'diameter of 0.32385 m and a wall thickness of 0.0127 m? Use an SMYS of 448.16 MPa, Young\'s '
        + 'modulus of 207000 MPa and Poisson\'s ratio of 0.3.',
    },
  },
};
