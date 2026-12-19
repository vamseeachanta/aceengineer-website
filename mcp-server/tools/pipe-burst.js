'use strict';

// Port of digitalmodel.subsea.pipeline.pipeline_pressure_workflow.api_burst_pressure, and with
// burst_design_factor and net_internal_pressure_mpa, of api_internal_pressure_check (issue #373).
// Keep the dimensions in metres and the division order used by Python at D/t = 15.
const { SITE, RefusedInput } = require('./common');
const { atMost, exceeds, below } = require('../limits');
const { PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, SMTS_MPA, internalPressure } = require('../unit-check');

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
      description: 'Optional burst design factor f_d chosen by the user for this pipe. No default. '
        + 'Give it with net_internal_pressure_mpa to add the allowable pressure check',
    },
    net_internal_pressure_mpa: {
      type: 'number', minimum: 0, maximum: 2000,
      description: 'Optional net internal pressure p_i - p_e [MPa] to check. No default. Give it with burst_design_factor',
    },
  },
};

const CHECK_PAIR = ['burst_design_factor', 'net_internal_pressure_mpa'];
const ABOVE_BURST_WARNING = 'The stated net internal pressure is above the burst pressure. '
  + 'Check that it is in MPa and not bar or psi.';

function crossCheck(args) {
  if (args.outside_diameter_m <= 2 * args.wall_thickness_m) {
    return 'outside_diameter_m must exceed twice wall_thickness_m';
  }
  if (below(args.smts_mpa, args.smys_mpa)) return 'smts_mpa must be at least smys_mpa';
  const given = CHECK_PAIR.filter(k => k in args);
  if (given.length === 1) {
    const missing = CHECK_PAIR.find(k => !(k in args));
    return `${missing} is required when ${given[0]} is given; the pressure check has no default`;
  }
  return null;
}

const unitChecks = [PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, SMTS_MPA, internalPressure('net_internal_pressure_mpa')];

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
  const checked = 'burst_design_factor' in args;
  const warnings = [];
  if (checked) {
    // api_internal_pressure_check: p_allowable = df_burst p_b, utilisation = (p_i - p_e) / p_allowable.
    const allowable = args.burst_design_factor * pressure;
    const utilisation = args.net_internal_pressure_mpa / allowable;
    Object.assign(result, {
      burst_design_factor: args.burst_design_factor,
      burst_design_factor_source: 'supplied by the user',
      net_internal_pressure_mpa: args.net_internal_pressure_mpa,
      allowable_pressure_mpa: allowable,
      utilisation,
      pass_fail: atMost(utilisation, 1) ? 'PASS' : 'FAIL',
    });
    if (exceeds(args.net_internal_pressure_mpa, pressure)) warnings.push(ABOVE_BURST_WARNING);
  }
  return {
    result,
    method: 'For D/t <= 15, p_b = 0.45 (SMYS + SMTS) ln(D / (D - 2t)). '
      + 'For D/t > 15, p_b = 0.90 (SMYS + SMTS) t / (D - t).',
    references: ['API RP 1111 Section 4.3.1 (burst pressure, as implemented by digitalmodel api_burst_pressure)'],
    citations: [{
      code_id: 'api-rp-1111-4t', publisher: 'API', revision: '2009', section: '4.3.1, equations (4) and (5)',
      wiki_path: 'wikis/pipeline-engineering/wiki/standards/api-rp-1111-4t.md',
      source_sibling: 'generic',
      note: checked
        ? 'The burst pressure equations were checked against the 2009 edition. The allowable pressure check is not the check of that clause.'
        : 'Burst pressure equations checked against the 2009 edition. Later editions were not checked.',
    }],
    assumptions: [
      'The calculation uses the supplied wall thickness and strengths without deductions or derating.',
      'digitalmodel selects the thick-wall form at D/t = 15. The two forms give slightly different pressures at the transition.',
      checked
        ? 'The burst design factor is the value supplied by the user. The tool does not state that it meets a code; '
          + 'the factor depends on the pipe (for example pipeline or riser) and is the user\'s choice. '
          + 'The check is (p_i - p_e) <= f_d × p_b, with utilisation (p_i - p_e) / (f_d × p_b) and PASS at utilisation <= 1. '
          + 'In API RP 1111 (2009) 4.3.1 this factor limits the hydrostatic test pressure, and the design pressure is limited to '
          + '0.80 of the test pressure. The tool does not apply the 0.80.'
        : 'No burst design factor is applied to p_b. Give burst_design_factor and net_internal_pressure_mpa together '
          + 'to add the allowable pressure check. The tool has no default factor.',
    ],
    validity_range: [
      'Steel pipe with D > 2t and SMTS >= SMYS. Without the optional pair the screen gives burst pressure only. '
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
    + 'Optional: give burst_design_factor and net_internal_pressure_mpa together to add the allowable pressure, '
    + 'utilisation and PASS or FAIL. There is no default factor: ask the user for it, '
    + 'because it depends on whether the pipe is a pipeline or a riser. '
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
  // Section 4.3.1, Equations (4) and (5), was read in the 2009 edition. Equations (1) to (3) there differ from the
  // optional allowable pressure check, so a reply with that check does not claim the edition.
  editionBasis: args => ('burst_design_factor' in args
    ? require('./common').EDITION_NOT_ESTABLISHED
    : require('./common').followsEdition('API RP 1111', '2009')),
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
        + '15. With a burst design factor and a net internal pressure supplied by the user, it adds the '
        + 'allowable pressure, utilisation and PASS or FAIL.',
      basis: 'API RP 1111 Section 4.3.1 as implemented by digitalmodel',
      example:
        'Using AceEngineer, estimate the burst pressure in MPa for a steel pipe with an outside '
        + 'diameter of 0.46875 m, a wall thickness of 0.03125 m, SMYS of 448.16 MPa and SMTS of 530.9 '
        + 'MPa. Which formula applies at D/t = 15?',
    },
  },
};
