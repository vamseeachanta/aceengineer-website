'use strict';

// Port of digitalmodel.subsea.pipeline.pipeline_pressure_workflow.api_burst_pressure.
// Keep the dimensions in metres and the division order used by Python at D/t = 15.
const { SITE, RefusedInput } = require('./common');

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outside_diameter_m', 'wall_thickness_m', 'smys_mpa', 'smts_mpa'],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.01, maximum: 5, description: 'Pipe outside diameter D [m]' },
    wall_thickness_m: { type: 'number', minimum: 0.001, maximum: 0.25, description: 'Wall thickness t [m], less than half the outside diameter' },
    smys_mpa: { type: 'number', minimum: 1, maximum: 2000, description: 'Specified minimum yield strength [MPa]' },
    smts_mpa: { type: 'number', minimum: 1, maximum: 2000, description: 'Specified minimum tensile strength [MPa], at least SMYS' },
  },
};

function crossCheck(args) {
  if (args.outside_diameter_m <= 2 * args.wall_thickness_m) {
    return 'outside_diameter_m must exceed twice wall_thickness_m';
  }
  if (args.smts_mpa < args.smys_mpa) return 'smts_mpa must be at least smys_mpa';
  return null;
}

function compute(args) {
  const { outside_diameter_m: d, wall_thickness_m: t } = args;
  const strength = args.smys_mpa + args.smts_mpa;
  const ratio = d / t;
  const thickWall = ratio <= 15;
  const pressure = thickWall
    ? 0.45 * strength * Math.log(d / (d - 2 * t))
    : 0.90 * strength * t / (d - t);
  if (!Number.isFinite(ratio) || !Number.isFinite(pressure) || pressure <= 0) {
    throw new RefusedInput('D/t or burst pressure falls outside the numeric range of this screen');
  }
  return {
    result: {
      burst_pressure_mpa: pressure,
      d_over_t: ratio,
      form: thickWall ? 'thick_wall' : 'thin_wall',
    },
    method: 'For D/t <= 15, p_b = 0.45 (SMYS + SMTS) ln(D / (D - 2t)). '
      + 'For D/t > 15, p_b = 0.90 (SMYS + SMTS) t / (D - t).',
    references: ['API RP 1111 Section 4.3.1 (burst pressure, as implemented by digitalmodel api_burst_pressure)'],
    citations: [{
      code_id: 'api-rp-1111-4t', publisher: 'API', revision: '2009', section: '4.3.1, equations (4) and (5)',
      wiki_path: 'wikis/pipeline-engineering/wiki/standards/api-rp-1111-4t.md',
      source_sibling: 'generic',
      note: 'Comparison reference only. The digitalmodel function does not specify an edition.',
    }],
    assumptions: [
      'The calculation uses the supplied wall thickness and strengths without deductions or derating.',
      'digitalmodel selects the thick-wall form at D/t = 15. The two forms give slightly different pressures at the transition.',
      'No burst design factor is applied to p_b. The separate digitalmodel api_internal_pressure_check '
        + 'uses p_allowable = df_burst × p_b and defaults df_burst to 0.72.',
    ],
    validity_range: [
      'Steel pipe with D > 2t and SMTS >= SMYS. This screen gives burst pressure only. '
        + 'It does not establish allowable pressure or assess combined loads.',
      'Tool limits are 0.01 to 5 m outside diameter, 0.001 to 0.25 m wall thickness and 1 to 2000 MPa for each strength.',
    ],
    warnings: [],
  };
}

module.exports = {
  name: 'pipe_burst',
  title: 'Pipe burst pressure (API RP 1111)',
  description:
    'Screen the unfactored burst pressure of steel pipe in MPa using the digitalmodel implementation of '
    + 'API RP 1111 Section 4.3.1. Returns D/t and the thick-wall or thin-wall form. '
    + 'No allowable pressure is calculated. Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.subsea.pipeline.pipeline_pressure_workflow.api_burst_pressure'],
  source: 'mcp-server/tools/pipe-burst.js',
  links: { related_demo: `${SITE}/demos/wall-thickness.html` },
  // Issue #374: no edition was confirmed on the publisher's page (publisher sites not reachable, 19 Dec 2026).
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  example: { outside_diameter_m: 0.46875, wall_thickness_m: 0.03125, smys_mpa: 448.16, smts_mpa: 530.9 },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 6,
    instructions: {
      rank: 7,
      text: 'unfactored pipe burst pressure',
    },
    label: {
      rank: 7,
      text: 'pipe burst',
      intro: 'estimate pipe burst, collapse or propagating buckle pressure',
    },
    page: {
      rank: 6,
      summary:
        'Unfactored pipe burst pressure in MPa from outside diameter D, wall thickness t, SMYS and '
        + 'SMTS. The calculation uses the thick-wall form at D/t &le; 15 and the thin-wall form above '
        + '15. It does not calculate allowable pressure.',
      basis: 'API RP 1111 Section 4.3.1 as implemented by digitalmodel',
      example:
        'Using AceEngineer, estimate the burst pressure in MPa for a steel pipe with an outside '
        + 'diameter of 0.46875 m, a wall thickness of 0.03125 m, SMYS of 448.16 MPa and SMTS of 530.9 '
        + 'MPa. Which formula applies at D/t = 15?',
    },
  },
};
