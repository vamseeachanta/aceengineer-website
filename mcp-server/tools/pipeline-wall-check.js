'use strict';

// Workflow (issue #583, pilot P199): four live tools in one call, run server-side in this order:
// pipe_pressure_containment_dnv (burst), pipe_collapse, propagating_buckle, submerged_pipe_weight.
// Each step is the live tool itself, called through the server's own calculate(), so every step
// envelope is the one that tool returns on its own for the same inputs. This module adds only the
// shared input set, the summary table, the governing check and the wall each check would need.
const { SITE, RefusedInput } = require('./common');
const { validate } = require('../validate');
const { CHECK_UNITS, WITHHELD_WARNING, inDoubtPasses, withhold } = require('../unit-check');
const { below, exceeds } = require('../limits');

const burst = require('./pipe-pressure-containment-dnv');
const collapse = require('./pipe-collapse');
const buckle = require('./propagating-buckle');
const weight = require('./submerged-pipe-weight');

// Fixed by the collapse step (pipe-collapse.js: ENGINE_E_MPA, ENGINE_NU, SEAWATER_DENSITY): the
// digitalmodel api_external_collapse_check has no E, ν or water density argument. The other steps
// use the same seawater density so that one water column is checked throughout.
const E_MPA = 207000;
const NU = 0.3;
const SEAWATER_KG_M3 = 1025;
const WALL_MIN_M = 0.001;
const WALL_MAX_M = 0.25;

// Field titles are units only: tools/list has 1,300 characters per added tool (the list limit of the acceptance checks).
// Fabrication tolerance, corrosion allowance and de-rating are left to pipe_pressure_containment_dnv for that reason,
// and the limits of SMTS and the upper limits of design pressure, densities and coating are those of the step tools, which refuse beyond them.
const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outside_diameter_m', 'wall_thickness_m', 'smys_mpa', 'smts_mpa', 'safety_class', 'design_pressure_mpa',
    'manufacturing', 'water_depth_m', 'steel_density_kg_m3', 'coating_density_kg_m3', 'coating_thickness_m', 'contents_density_kg_m3'],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.01, maximum: 5, description: '[m]' },
    wall_thickness_m: { type: 'number', minimum: WALL_MIN_M, maximum: WALL_MAX_M, description: '[m]' },
    smys_mpa: { type: 'number', minimum: 1, maximum: 2000, description: '[MPa]' },
    smts_mpa: { type: 'number', description: '[MPa]' },
    safety_class: { enum: ['low', 'normal', 'high'] },
    design_pressure_mpa: { type: 'number', minimum: 0, description: '[MPa]' },
    manufacturing: { enum: ['seamless', 'ERW', 'DSAW'] },
    water_depth_m: { type: 'number', minimum: 0, maximum: 4000, description: '[m]' },
    steel_density_kg_m3: { type: 'number', exclusiveMinimum: 0, description: '[kg/m3]' },
    coating_density_kg_m3: { type: 'number', minimum: 0, description: '[kg/m3]' },
    coating_thickness_m: { type: 'number', minimum: 0, description: '[m]' },
    contents_density_kg_m3: { type: 'number', minimum: 0, description: '[kg/m3]' },
  },
};

/** The arguments of each step, in order, from the shared input set. */
function stepCalls(args) {
  const pipe = { outside_diameter_m: args.outside_diameter_m, wall_thickness_m: args.wall_thickness_m };
  const burstArgs = {
    ...pipe, smys_mpa: args.smys_mpa, smts_mpa: args.smts_mpa, safety_class: args.safety_class,
    design_pressure_mpa: args.design_pressure_mpa,
  };
  return [
    { check: 'burst', tool: burst, args: burstArgs },
    {
      check: 'collapse', tool: collapse,
      args: { ...pipe, smys_mpa: args.smys_mpa, youngs_modulus_mpa: E_MPA, poisson_ratio: NU, manufacturing: args.manufacturing, water_depth_m: args.water_depth_m },
    },
    {
      check: 'propagating_buckle', tool: buckle,
      args: { ...pipe, smys_mpa: args.smys_mpa, water_depth_m: args.water_depth_m, seawater_density_kg_m3: SEAWATER_KG_M3 },
    },
    {
      check: 'specific_gravity', tool: weight,
      args: {
        ...pipe, steel_density_kg_m3: args.steel_density_kg_m3, coating_density_kg_m3: args.coating_density_kg_m3,
        coating_thickness_m: args.coating_thickness_m, contents_density_kg_m3: args.contents_density_kg_m3, water_density_kg_m3: SEAWATER_KG_M3,
      },
    },
  ];
}

const CRITERIA = {
  burst: 'design pressure ≤ MAOP (DNV-OS-F101, October 2013, Section 5 factors assumed). Utilisation = design_pressure_to_maop',
  collapse: 'water pressure ≤ f_o p_c (API RP 1111, 2009, equations (9) and (10) assumed, no ovality). Utilisation = water pressure / allowable',
  propagating_buckle: 'water pressure < 0.80 p_p (API RP 1111, 2009, 4.3.2.3, equation (18) and factor assumed). At or above this limit, assess buckle arrestors or a thicker wall. Utilisation = external_to_arrestor_limit_ratio',
  specific_gravity: 'specific gravity > 1, so the pipe sinks with minimum contents. Utilisation = 1 / specific gravity. Weight basis assumed from DNV-RP-F109 clauses 1.5 and 2.3. On-bottom stability is not assessed',
};

const REFERENCES = [
  'DNV-OS-F101 (October 2013) Section 5 pressure containment factors assumed for burst.',
  'API RP 1111 (2009) equations (9) and (10) and collapse factors assumed for external pressure.',
  'API RP 1111 (2009) Section 4.3.2.3, equation (18) and arrestor factor 0.80 assumed for propagating buckle.',
  'DNV-RP-F109 (October 2010, amended November 2011) clauses 1.5 and 2.3 assumed for submerged weight.',
];

/** Apply the workflow criteria to the unmodified step results. */
function judge(check, r) {
  switch (check) {
    case 'burst':
      return { utilisation: r.design_pressure_to_maop, pass: r.design_pressure_within_maop === true, withheld: r.design_pressure_within_maop === null };
    case 'collapse':
      return { utilisation: r.utilisation, pass: r.pass_fail === 'PASS', withheld: r.pass_fail === 'CHECK_UNITS' };
    case 'propagating_buckle': {
      const pass = below(r.external_to_arrestor_limit_ratio, 1);
      return { utilisation: r.external_to_arrestor_limit_ratio, pass, withheld: pass && r.depth_exceeds_arrestor_limit === null };
    }
    default: {
      const displaced = r.displaced_water_mass_kg_per_m;
      const sg = (r.steel_mass_kg_per_m + r.coating_mass_kg_per_m + r.contents_mass_kg_per_m) / displaced;
      return { utilisation: 1 / sg, pass: exceeds(sg, 1), specific_gravity: sg };
    }
  }
}

/** Size to the full nominal resistance for inclusive checks and clear both strict limits. */
function passesAt(step, t) {
  try {
    const { result } = step.tool.compute({ ...step.args, wall_thickness_m: t });
    const { pass, utilisation } = judge(step.check, result);
    return pass && utilisation <= 1;
  } catch (error) {
    if (error instanceof RefusedInput) return false;
    throw error;
  }
}

/**
 * The least wall within the tool limits that satisfies the sizing criterion, by bisection to double precision.
 * Each utilisation falls as the wall grows (burst, collapse and buckle pressures rise with t/D; the specific
 * gravity rises with t when the steel is denser than the contents). Returns the passing side of the bracket.
 */
function requiredWall(step, d) {
  const hi0 = Math.min(WALL_MAX_M, d / 2 * (1 - 1e-9));
  if (passesAt(step, WALL_MIN_M)) return { required_wall_thickness_m: WALL_MIN_M, required_wall_basis: 'at most the tool minimum wall of 0.001 m' };
  if (!passesAt(step, hi0)) return { required_wall_thickness_m: null, required_wall_basis: 'not reached within the tool limit on wall thickness (0.25 m or D/2)' };
  let lo = WALL_MIN_M;
  let hi = hi0;
  for (let i = 0; i < 200; i += 1) {
    const mid = (lo + hi) / 2;
    if (mid === lo || mid === hi) break;
    if (passesAt(step, mid)) hi = mid; else lo = mid;
  }
  return { required_wall_thickness_m: hi, required_wall_basis: 'passing wall by bisection to double precision, other inputs held' };
}

function crossCheck(args) {
  if (args.outside_diameter_m <= 2 * args.wall_thickness_m) return 'outside_diameter_m must exceed twice wall_thickness_m';
  if (args.smts_mpa < args.smys_mpa) return 'smts_mpa must be at least smys_mpa';
  return null;
}

/** Each step through the server, as one tools/call to that tool. Loaded late: server.js loads this module. */
function runSteps(args, env) {
  const { calculate } = require('../server');
  return stepCalls(args).map(step => {
    const answer = calculate({ name: step.tool.name, arguments: step.args }, env);
    if (answer.state !== 'ok') {
      const text = answer.result ? answer.result.content[0].text : 'the step could not be completed';
      throw new RefusedInput(`step ${step.tool.name}: ${text.replace(/^Input refused\.\s*/, '')}`);
    }
    return { ...step, envelope: answer.result.structuredContent };
  });
}

// Only the workflow has a sinking verdict. Apply the weight tool's unit rules to that
// row, without changing its step envelope or the numerical sizing calculation.
const sinking = { unitChecks: weight.unitChecks, verdicts: [{ field: 'pass_fail', pass: 'PASS' }] };

// The report reads saved JSON, including pre-fix replies. Null means that no wall within the tool limits works.
const verdictSchema = { enum: ['PASS', 'FAIL', CHECK_UNITS] };
const wall = { ...inputSchema.properties.wall_thickness_m, type: ['number', 'null'] };
const checkName = { enum: Object.keys(CRITERIA) };
const resultSchema = {
  type: 'object',
  required: ['overall', 'governing_check', 'governing_required_wall_thickness_m', 'wall_thickness_m', 'checks'],
  properties: {
    overall: verdictSchema, governing_check: checkName, governing_required_wall_thickness_m: wall,
    wall_thickness_m: inputSchema.properties.wall_thickness_m,
    checks: {
      type: 'array', minItems: 4, maxItems: 4,
      items: {
        type: 'object', required: ['check', 'pass_fail', 'utilisation', 'required_wall_thickness_m'],
        properties: {
          check: checkName, pass_fail: verdictSchema, utilisation: { type: 'number', minimum: 0 },
          required_wall_thickness_m: wall, specific_gravity: { type: 'number', exclusiveMinimum: 0 },
        },
      },
    },
  },
};

/** Validated workflow inputs and four result rows. Never promote a withheld verdict or override a failure. */
function workflowVerdicts(args, result) {
  const checks = result.checks.map(row => {
    if (row.check !== 'specific_gravity') return row;
    const doubtful = inDoubtPasses(sinking, { ...args, water_density_kg_m3: SEAWATER_KG_M3 }, row);
    return doubtful.length ? withhold(doubtful, row) : row;
  });
  const decisions = [result.overall, ...checks.map(row => row.pass_fail)];
  const overall = decisions.includes('FAIL') ? 'FAIL' : decisions.includes(CHECK_UNITS) ? CHECK_UNITS : 'PASS';
  return { ...result, checks, overall };
}

/** All twelve schema fields are required. Each step validates its own tighter bounds through calculate(). */
function compute(args, env = {}) {
  const problem = validate(inputSchema, args) || crossCheck(args);
  if (problem) throw new RefusedInput(problem);
  const steps = runSteps(args, env);
  const summary = steps.map(step => {
    const verdict = judge(step.check, step.envelope.result);
    return {
      check: step.check,
      tool: step.tool.name,
      criterion: CRITERIA[step.check],
      utilisation: verdict.utilisation,
      pass_fail: verdict.withheld ? 'CHECK_UNITS' : (verdict.pass ? 'PASS' : 'FAIL'),
      ...(verdict.specific_gravity === undefined ? {} : { specific_gravity: verdict.specific_gravity }),
      ...requiredWall(step, args.outside_diameter_m),
    };
  });
  if (!summary.every(row => Number.isFinite(row.utilisation))) {
    throw new RefusedInput('a step utilisation falls outside the numeric range of this screen');
  }
  // The governing check needs the thickest wall; a check not met within the wall limits governs first.
  const need = row => (row.required_wall_thickness_m === null ? Infinity : row.required_wall_thickness_m);
  const governing = summary.reduce((a, b) => (need(b) > need(a) ? b : a));
  const result = workflowVerdicts(args, {
    governing_check: governing.check,
    governing_required_wall_thickness_m: governing.required_wall_thickness_m,
    wall_thickness_m: args.wall_thickness_m,
    checks: summary,
  });
  const warnings = [];
  for (const step of steps) for (const w of step.envelope.warnings) warnings.push(`${step.tool.name}: ${w}`);
  if (result.checks.some(row => row.pass_fail === CHECK_UNITS)) warnings.push(WITHHELD_WARNING);
  if (governing.required_wall_thickness_m === null) {
    warnings.push(`${governing.check} is not met at any wall within the tool limits. Change the diameter, grade or route.`);
  }
  return {
    result,
    method: 'Runs pipe_pressure_containment_dnv, pipe_collapse, propagating_buckle and submerged_pipe_weight in that order on one input set. '
      + 'steps holds each tool\'s own envelope unchanged. Each row applies its criterion to that tool\'s result. '
      + 'Bisection finds the least passing wall with utilisation at most 1 and all other inputs held. '
      + 'The governing check is the one that needs the thickest wall.',
    references: REFERENCES,
    // Keep the step records intact. The workflow has not independently verified their clause attributions.
    citations: steps.flatMap(step => step.envelope.method.citations)
      .filter(c => c.code_id !== 'dnv-st-f101')
      .map(c => c.publisher === 'digitalmodel' ? c
        : { ...c, note: 'Clause and factors assumed for this workflow. See the step for its edition record.' }),
    assumptions: [
      `The collapse step fixes E = ${E_MPA} MPa, ν = ${NU} and seawater ${SEAWATER_KG_M3} kg/m3. The buckle and weight steps use the same seawater density.`,
      'All four steps use the nominal wall: no fabrication tolerance, corrosion allowance or de-rating. Call pipe_pressure_containment_dnv for those.',
      'Burst credits no external pressure. Collapse takes internal pressure as zero. The specific gravity uses the minimum contents density given.',
      'Each step\'s own assumptions are in steps.',
    ],
    validity_range: [
      'Steel pipe with D > 2t and SMTS ≥ SMYS, within the limits of each of the four tools. '
        + 'This screen does not assess combined loads, ovality, on-bottom stability, installation or the mill test.',
    ],
    warnings,
    steps: steps.map(step => step.envelope),
  };
}

// The edition lines of the step tools in one sentence, in the fixed form of tools/common.js followsEdition.
function joinedEditions(...lines) {
  const parts = lines.map(line => /^Follows (.+)\. A later edition \((.+)\) exists and was not checked\.$/.exec(line));
  if (parts.some(p => !p)) throw new Error('step edition line is not in the fixed form');
  const unique = parts.filter((p, i) => parts.findIndex(q => q[1] === p[1]) === i);
  return `Follows ${unique.map(p => p[1]).join('; ')}. A later edition (${unique.map(p => p[2]).join('; ')}) exists and was not checked.`;
}

const PROMPT = {
  name: 'pipeline_wall_check_steps',
  title: 'Pipeline wall check, one step at a time',
  description: 'Walks through the four calls of pipeline_wall_check one by one, so each step result can be read before the next.',
  arguments: [
    { name: 'pipe', description: 'Outside diameter, wall, SMYS and SMTS, safety class, manufacture and design pressure, as the user gives them', required: false },
    { name: 'site', description: 'Water depth, contents density, coating density and thickness, steel density, as the user gives them', required: false },
  ],
};

function promptText(given = {}) {
  const lines = [
    'Run a pipeline wall check with the Deckhand tools, one call at a time. Ask the user for any input that is missing. Do not guess it.',
    given.pipe ? `Pipe, as the user gave it: ${given.pipe}` : null,
    given.site ? `Site and contents, as the user gave them: ${given.site}` : null,
    '1. Call pipe_pressure_containment_dnv with outside_diameter_m, wall_thickness_m, smys_mpa, smts_mpa, safety_class and design_pressure_mpa. '
      + 'Report design_pressure_to_maop and design_pressure_within_maop.',
    `2. Call pipe_collapse with the same diameter, wall and SMYS, youngs_modulus_mpa ${E_MPA}, poisson_ratio ${NU}, manufacturing and water_depth_m. `
      + 'Report utilisation and pass_fail.',
    `3. Call propagating_buckle with the same diameter, wall and SMYS, water_depth_m and seawater_density_kg_m3 ${SEAWATER_KG_M3}. `
      + 'Report external_to_arrestor_limit_ratio and depth_exceeds_arrestor_limit.',
    `4. Call submerged_pipe_weight with the same diameter and wall, steel, coating and contents densities, coating_thickness_m and water_density_kg_m3 ${SEAWATER_KG_M3}. `
      + 'Report the submerged weight and the specific gravity, (steel + coating + contents mass) / displaced water mass.',
    '5. Tabulate check, utilisation and verdict. Withhold passes for uncertain units, including density. A failure takes priority. The same four steps in one call are the tool pipeline_wall_check, which also gives the wall each check needs.',
    'Report warnings, assumptions, method references and edition basis with each result. Show the notice: "Screening result. Verify with a qualified engineer before use."',
  ];
  return lines.filter(Boolean).join('\n');
}

module.exports = {
  name: 'pipeline_wall_check',
  title: 'Pipeline wall check (burst, collapse, propagating buckle, specific gravity)',
  description: 'Burst, collapse, buckle, SG: governing check, wall needed. Counts as 4 calls.',
  inputSchema,
  crossCheck,
  compute,
  workflowVerdicts,
  resultSchema,
  verdicts: [{ field: 'overall', pass: 'PASS' }],
  stepCalls,
  stepCount: 4,
  prompt: { ...PROMPT, text: promptText },
  portedFrom: [...burst.portedFrom, ...collapse.portedFrom, ...buckle.portedFrom, ...weight.portedFrom],
  source: 'mcp-server/tools/pipeline-wall-check.js',
  links: { related_demo: `${SITE}/demos/wall-thickness.html` },
  // Issue #374 record: the editions are those of the four step tools, each with its record in its own module
  // (pipe-pressure-containment-dnv.js, pipe-collapse.js, propagating-buckle.js, submerged-pipe-weight.js).
  // Each step envelope carries its own edition_basis as well.
  editionBasis: joinedEditions(burst.editionBasis, collapse.editionBasis, buckle.editionBasis, weight.editionBasis),
  example: {
    outside_diameter_m: 0.32385, wall_thickness_m: 0.0127, smys_mpa: 448.16, smts_mpa: 530.9, safety_class: 'normal',
    design_pressure_mpa: 15, manufacturing: 'seamless', water_depth_m: 200,
    steel_density_kg_m3: 7850, coating_density_kg_m3: 900, coating_thickness_m: 0.003, contents_density_kg_m3: 0,
  },
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand calculation of the summary and required walls by scripts/mcp/build-pipeline-wall-check-golden.js, not the workflow '
        + '(the website golden fixture pipeline_wall_check.json, 4 cases, issue #583). First case, X65 12.75 in x 0.5 in, 10 MPa in 1500 m: '
        + 'p_w = 1025 x 9.81 x 1500 = 15.0829 MPa, p_p = 24 x 448.16 x (0.0127 / 0.32385)^2.4 = 4.5284 MPa, utilisation 15.0829 / (0.80 x 4.5284) = 4.1634, '
        + 'required wall 0.32385 x (15.0829 / (0.80 x 24 x 448.16))^(1 / 2.4) = 0.023009 m, propagating buckle governs. '
        + 'Each step is compared with digitalmodel in its own parity file and states its own evidence; the workflow has no digitalmodel function of its own.',
    },
    known_limits: [
      'The evidence of each check is that of its step tool: collapse is checked against the API RP 1111 (2009) Annex D example, burst, propagating buckle and specific gravity by hand only.',
      'Nominal wall in every step: fabrication tolerance, corrosion allowance and de-rating are not applied, so the required walls are lower than a design wall that includes them.',
      'Combined loads, ovality, on-bottom stability, installation and the mill test are not assessed.',
      'Collapse fixes E = 207000 MPa and ν = 0.3; burst credits no external pressure and collapse takes internal pressure as zero.',
    ],
  },
  catalog: {
    label: { rank: 9, text: 'pipeline wall check workflow' },
    page: {
      rank: 9,
      summary: 'Four live pipe tools in one call: burst, collapse, propagating buckle and specific gravity, the governing check and the wall each needs.',
      basis: 'Assumed clauses and factors from DNV-OS-F101 (October 2013), API RP 1111 (2009) and DNV-RP-F109 (2010, amended 2011)',
      example: 'Check a 12.75 in X65 line, 0.5 in wall, 15 MPa design pressure, 200 m water, empty, seamless.',
    },
  },
};
