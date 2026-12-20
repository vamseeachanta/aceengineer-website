'use strict';

// Port of digitalmodel.subsea.pipeline.pipeline_pressure_workflow.api_burst_pressure, and with
// burst_design_factor, net_internal_pressure_mpa and pressure_type, of api_internal_pressure_check (issue #373).
// Keep the dimensions in metres and the division order used by Python at D/t = 15.
const { SITE, RefusedInput, followsEdition } = require('./common');
const { atMost, exceeds, below } = require('../limits');
const { PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, SMTS_MPA, internalPressure, pressureInKsi } = require('../unit-check');

// API RP 1111 (2009) 4.3.1, Equations (1) to (3): the limit on each pressure as a share of the test pressure limit f_d p_b.
const PRESSURE_FACTORS = { hydrostatic_test: 1, design_pressure: 0.8, incidental_pressure: 0.9 };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outside_diameter_m', 'wall_thickness_m', 'smys_mpa', 'smts_mpa'],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.01, maximum: 5, description: 'Pipe outside diameter D [m]' },
    wall_thickness_m: { type: 'number', minimum: 0.001, maximum: 0.25, description: 'Wall thickness t [m], less than half the outside diameter' },
    smys_mpa: { type: 'number', minimum: 1, maximum: 2000, description: 'Specified minimum yield strength [MPa]' },
    smts_mpa: { type: 'number', minimum: 1, maximum: 2000, description: 'Specified minimum tensile strength [MPa], at least SMYS' },
    burst_design_factor: {
      type: 'number', exclusiveMinimum: 0, maximum: 1,
      description: 'Optional burst design factor f_d [dimensionless] on the hydrostatic test pressure, chosen by the user for this pipe. No default. '
        + 'API RP 1111 (2009) gives 0.90 for pipelines and 0.75 for pipeline risers. Enter f_d alone, not multiplied by 0.80. '
        + 'Give it with net_internal_pressure_mpa and pressure_type',
    },
    net_internal_pressure_mpa: {
      type: 'number', minimum: 0, maximum: 2000,
      description: 'Optional net internal pressure p_i - p_e [MPa] to check. No default. Give it with burst_design_factor and pressure_type',
    },
    pressure_type: {
      enum: Object.keys(PRESSURE_FACTORS),
      description: 'Which pressure net_internal_pressure_mpa is: hydrostatic_test (limit f_d p_b), design_pressure (limit 0.80 f_d p_b) or '
        + 'incidental_pressure, the incidental overpressure (limit 0.90 f_d p_b). No default: ask the user. Give it with the other two',
    },
  },
};

const CHECK_INPUTS = ['burst_design_factor', 'net_internal_pressure_mpa', 'pressure_type'];
const ABOVE_BURST_WARNING = 'The stated net internal pressure is above the burst pressure. '
  + 'Check that it is in MPa and not bar or psi.';

function crossCheck(args) {
  if (args.outside_diameter_m <= 2 * args.wall_thickness_m) {
    return 'outside_diameter_m must exceed twice wall_thickness_m';
  }
  if (below(args.smts_mpa, args.smys_mpa)) return 'smts_mpa must be at least smys_mpa';
  const missing = CHECK_INPUTS.filter(k => !(k in args));
  if (missing.length && missing.length < CHECK_INPUTS.length) {
    return `the pressure check also needs ${missing.join(' and ')}; it has no defaults`;
  }
  return null;
}

const unitChecks = [PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, SMTS_MPA, internalPressure('net_internal_pressure_mpa'),
  pressureInKsi({
    field: 'net_internal_pressure_mpa', use: r => r.utilisation, of: 'the allowable pressure', compute, verdict: ['pass_fail', 'PASS'],
  })];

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
  const result = {
    burst_pressure_mpa: pressure,
    d_over_t: ratio,
    form: thickWall ? 'thick_wall' : 'thin_wall',
  };
  const checked = 'pressure_type' in args;
  const warnings = [];
  if (checked) {
    // api_internal_pressure_check: p_allowable = factor df_burst p_b, utilisation = (p_i - p_e) / p_allowable.
    const limitFor = type => PRESSURE_FACTORS[type] * args.burst_design_factor * pressure;
    const allowable = limitFor(args.pressure_type);
    const utilisation = args.net_internal_pressure_mpa / allowable;
    Object.assign(result, {
      burst_design_factor: args.burst_design_factor,
      burst_design_factor_source: 'supplied by the user',
      net_internal_pressure_mpa: args.net_internal_pressure_mpa,
      pressure_type: args.pressure_type,
      test_pressure_limit_mpa: limitFor('hydrostatic_test'),
      design_pressure_limit_mpa: limitFor('design_pressure'),
      incidental_pressure_limit_mpa: limitFor('incidental_pressure'),
      allowable_pressure_mpa: allowable,
      utilisation,
      pass_fail: atMost(utilisation, 1) ? 'PASS' : 'FAIL',
    });
    if (exceeds(args.net_internal_pressure_mpa, pressure)) warnings.push(ABOVE_BURST_WARNING);
  }
  return {
    result,
    method: 'For D/t <= 15, p_b = 0.45 (SMYS + SMTS) ln(D / (D - 2t)). '
      + 'For D/t > 15, p_b = 0.90 (SMYS + SMTS) t / (D - t).'
      + (checked ? ' Limits on p_i - p_e: f_d p_b for the hydrostatic test pressure, 0.80 f_d p_b for the design pressure and '
        + '0.90 f_d p_b for the incidental overpressure. Utilisation is (p_i - p_e) divided by the limit for pressure_type.' : ''),
    references: ['API RP 1111 Section 4.3.1 (burst pressure, as implemented by digitalmodel api_burst_pressure)',
      ...(checked ? ['API RP 1111 (2009) Section 4.3.1, Equations (1) to (3) (limits on test, design and incidental pressure)'] : [])],
    citations: [{
      code_id: 'api-rp-1111-4t', publisher: 'API', revision: '2009', section: checked ? '4.3.1, equations (1) to (5)' : '4.3.1, equations (4) and (5)',
      wiki_path: 'wikis/pipeline-engineering/wiki/standards/api-rp-1111-4t.md',
      source_sibling: 'generic',
      note: checked
        ? 'Burst pressure equations and pressure limits checked against the 2009 edition. Later editions were not checked.'
        : 'Burst pressure equations checked against the 2009 edition. Later editions were not checked.',
    }],
    assumptions: [
      'The calculation uses the supplied wall thickness and strengths without deductions or derating.',
      'digitalmodel selects the thick-wall form at D/t = 15. The two forms give slightly different pressures at the transition.',
      checked
        ? 'The burst design factor is the value supplied by the user, taken as f_d on the test pressure. The tool does not state that it '
          + 'meets a code; the factor depends on the pipe (for example pipeline or riser) and is the user\'s choice. '
          + 'The weld joint factor and the temperature derating factor of the clause are taken as 1.0; the 2009 edition allows the '
          + 'derating factor of 1.0 below 121 °C.'
        : 'No burst design factor is applied to p_b. Give burst_design_factor, net_internal_pressure_mpa and pressure_type together '
          + 'to add the allowable pressure check. The tool has no default factor.',
      ...(checked ? ['For a design or operating pressure enter the wall thickness without the corrosion allowance.'] : []),
    ],
    validity_range: [
      'Steel pipe with D > 2t and SMTS >= SMYS. Without the three optional inputs the screen gives burst pressure only. '
        + 'It does not assess combined loads.',
      'Tool limits are 0.01 to 5 m outside diameter, 0.001 to 0.25 m wall thickness and 1 to 2000 MPa for each strength. '
        + 'burst_design_factor is above 0 and at most 1; net_internal_pressure_mpa is 0 to 2000 MPa.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'pipe_burst',
  title: 'Pipe burst pressure (API RP 1111)',
  description:
    'Screen the unfactored burst pressure of steel pipe in MPa using the digitalmodel implementation of '
    + 'API RP 1111 Section 4.3.1. Returns D/t and the thick-wall or thin-wall form. '
    + 'Optional: give burst_design_factor, net_internal_pressure_mpa and pressure_type together to add the allowable pressure, '
    + 'utilisation and PASS or FAIL. There is no default factor: ask the user for it, '
    + 'because it depends on whether the pipe is a pipeline or a riser. Ask also whether the pressure is a hydrostatic test, design or '
    + 'incidental pressure, because the design pressure limit is 0.80 of the test pressure limit. '
    + 'Supply diameter and wall thickness in m, and SMYS and SMTS in MPa. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'pass_fail', pass: 'PASS' }],
  portedFrom: [
    'digitalmodel.subsea.pipeline.pipeline_pressure_workflow.api_burst_pressure',
    'digitalmodel.subsea.pipeline.pipeline_pressure_workflow.api_internal_pressure_check',
  ],
  source: 'mcp-server/tools/pipe-burst.js',
  links: { related_demo: `${SITE}/demos/wall-thickness.html` },
  // Issue #374 record: review_basis in tests/js/fixtures/mcp-golden/pipe_burst.json.
  // Section 4.3.1, Equations (1) to (5), was read in the 2009 edition.
  editionBasis: followsEdition('API RP 1111', '2009'),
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
        + '15. With a burst design factor, a net internal pressure and the type of that pressure (test, design '
        + 'or incidental) supplied by the user, it adds the allowable pressure, utilisation and PASS or FAIL.',
      basis: 'API RP 1111 Section 4.3.1 as implemented by digitalmodel',
      example:
        'Using AceEngineer, estimate the burst pressure in MPa for a steel pipe with an outside '
        + 'diameter of 0.46875 m, a wall thickness of 0.03125 m, SMYS of 448.16 MPa and SMTS of 530.9 '
        + 'MPa. Which formula applies at D/t = 15?',
    },
  },
};
