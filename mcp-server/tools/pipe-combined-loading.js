'use strict';

// Port of digitalmodel.subsea.pipeline.pipeline_pressure.api_combined_loading_internal_check
// with the bending moment set to zero. Equation (8) of API RP 1111 has no bending term.
const { RefusedInput } = require('./common');
const { atMost, below, atLeast } = require('../limits');
const {
  PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, SMTS_MPA, internalPressure, externalPressure, readAs, pressureInKsi,
} = require('../unit-check');

// Limits of Equation (8), repeated in Section 4.6.3.
const LIMITS = { operational: 0.90, extreme: 0.96, hydrotest: 0.96 };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'outside_diameter_m', 'wall_thickness_m', 'smys_mpa', 'smts_mpa',
    'internal_pressure_mpa', 'external_pressure_mpa', 'effective_tension_kn', 'load_condition',
  ],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.01, maximum: 5, description: '[m]' },
    wall_thickness_m: { type: 'number', minimum: 0.001, maximum: 0.25, description: 't < D/2 [m]' },
    smys_mpa: { type: 'number', minimum: 1, maximum: 2000, description: '[MPa]' },
    smts_mpa: { type: 'number', minimum: 1, maximum: 2000, description: '≥ SMYS [MPa]' },
    internal_pressure_mpa: { type: 'number', minimum: 0, maximum: 1000, description: '≥ external [MPa]' },
    external_pressure_mpa: { type: 'number', minimum: 0, maximum: 1000, description: '[MPa]' },
    effective_tension_kn: { type: 'number', minimum: -1000000, maximum: 1000000, title: 'Static + dynamic, tension positive [kN]', description: 'Static + dynamic, positive effective tension [kN]' },
    load_condition: { enum: Object.keys(LIMITS), description: 'Operational 0.90, others 0.96' },
  },
};

function crossCheck(args) {
  if (args.outside_diameter_m <= 2 * args.wall_thickness_m) {
    return 'outside_diameter_m must exceed twice wall_thickness_m';
  }
  if (below(args.smts_mpa, args.smys_mpa)) return 'smts_mpa must be at least smys_mpa';
  if (below(args.internal_pressure_mpa, args.external_pressure_mpa)) {
    return 'internal_pressure_mpa must be at least external_pressure_mpa. Net external pressure needs a collapse check';
  }
  return null;
}

// A tension in MN read as kN is 1000 times too small. Below 0.2 % of yield the same number in MN is at most
// twice the yield tension, so it could be a real load. The limit is this tool's own, not that of API RP 1111.
const MIN_TENSION_TO_YIELD = 0.002;

const unitChecks = [
  PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, SMTS_MPA,
  internalPressure('internal_pressure_mpa'), externalPressure('external_pressure_mpa'),
  {
    // The internal pressure against the limit on the pressure term, not the net pressure: a line full at depth has a low net pressure.
    ...pressureInKsi({
      field: 'internal_pressure_mpa', others: ['external_pressure_mpa'], use: r => r.internal_pressure_use, of: 'the pressure limit', verdict: ['pass_fail', 'PASS'],
      compute: args => {
        const { result } = compute(args);
        return { result: { ...result, internal_pressure_use: args.internal_pressure_mpa / (result.burst_pressure_mpa * result.combined_load_limit) } };
      },
    }),
  },
  {
    field: 'effective_tension_kn', unit: 'kN', low: 0.1, high: 20000,
    basis: '0.1 kN is 10 kg-force and the largest pipelay tensioners hold about 2,000 t, 20,000 kN',
    hint: 'A tension in N must be divided by 1000, in MN multiplied by 1000 and in tonnes-force multiplied by 9.81.',
  },
  {
    ordinary: 'effective_tension_kn at least 0.2 % of the yield tension where the same number in MN would fail the check',
    relation: args => {
      const tension = args.effective_tension_kn;
      if (tension === 0 || atLeast(compute(args).result.tension_ratio, MIN_TENSION_TO_YIELD)) return null;
      if (compute({ ...args, effective_tension_kn: tension * 1000 }).result.pass_fail === 'PASS') return null;
      return `Check the unit of effective_tension_kn. It is read in kN, and the value, ${readAs(tension, 'kN')}, is below 0.2 % of the yield `
        + `tension of this pipe. The ordinary range is 0.2 % or more, because a smaller tension does not affect the check. ${tension} MN would fail it. `
        + 'A tension in MN must be multiplied by 1000. If the tension is this small, enter 0: the utilisation changes by less than 0.0023.';
    },
  },
];

function compute(args) {
  const { outside_diameter_m: d, wall_thickness_m: t } = args;
  const strength = args.smys_mpa + args.smts_mpa;
  const burst = d / t <= 15
    ? 0.45 * strength * Math.log(d / (d - 2 * t))
    : 0.90 * strength * t / (d - t);
  const yieldTension = args.smys_mpa * 1e6 * Math.PI * (d - t) * t;
  const pressureRatio = (args.internal_pressure_mpa - args.external_pressure_mpa) / burst;
  const tensionRatio = Math.abs(args.effective_tension_kn * 1000) / yieldTension;
  const combined = Math.sqrt(pressureRatio * pressureRatio + tensionRatio * tensionRatio);
  const limit = LIMITS[args.load_condition];
  const utilisation = combined / limit;
  const result = {
    pass_fail: atMost(utilisation, 1) ? 'PASS' : 'FAIL',
    utilisation,
    combined_load_ratio: combined,
    combined_load_limit: limit,
    pressure_ratio: pressureRatio,
    tension_ratio: tensionRatio,
    burst_pressure_mpa: burst,
    yield_tension_kn: yieldTension / 1000,
  };
  if (![utilisation, burst, yieldTension].every(Number.isFinite) || burst <= 0 || yieldTension <= 0) {
    throw new RefusedInput('The combined load ratio falls outside the numeric range of this screen');
  }
  const warnings = [];
  if (args.effective_tension_kn < 0) {
    warnings.push('Effective tension is negative (compression). Equation (8) squares the term, so the result does not cover '
      + 'global buckling or axial collapse under compression (API RP 1111 Section 4.3.1.3).');
  }
  return {
    result,
    method: 'sqrt(((Pi - Po) / Pb)² + (Teff / Ty)²) <= 0.90 for operational loads, 0.96 for extreme loads and 0.96 for hydrotest loads. '
      + 'Ty = SMYS × A with A = π (D - t) t. For D/t <= 15, Pb = 0.45 (SMYS + SMTS) ln(D / (D - 2t)). '
      + 'For D/t > 15, Pb = 0.90 (SMYS + SMTS) t / (D - t). Utilisation is the left side divided by the limit.',
    references: [
      'API RP 1111 (2009) Section 4.3.1.2, Equation (8) (combined load design); limits also in Section 4.6.3',
      'API RP 1111 Section 4.3.1 (burst pressure, as implemented by digitalmodel)',
    ],
    citations: [{
      code_id: 'api-rp-1111-4t', publisher: 'API', revision: '2009', section: '4.3.1.2, equation (8)',
      wiki_path: 'wikis/pipeline-engineering/wiki/standards/api-rp-1111-4t.md',
      source_sibling: 'generic',
      note: 'Clause and limits checked against the 2009 edition. Later editions were not checked.',
    }],
    assumptions: [
      'The calculation uses the supplied wall thickness and strengths without deductions or derating.',
      'The tension is the effective tension, which includes the internal and external pressure end loads.',
      'Bending moment is not an input, because Equation (8) has no bending term.',
    ],
    validity_range: [
      'Internal pressure at or above external pressure. Bending with net external pressure is a separate check in Section 4.3.2.2.',
      'The burst pressure design check (Section 4.3.1) and the effective tension limit (Section 4.3.1.1) apply separately '
        + 'and are not made here. A PASS covers Equation (8) only.',
      'Tool limits are 0.01 to 5 m outside diameter, 0.001 to 0.25 m wall thickness, 1 to 2000 MPa for each strength, '
        + '0 to 1000 MPa for each pressure and 1,000,000 kN of tension or compression.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'pipe_combined_loading',
  title: 'Pipe combined pressure and tension check (API RP 1111)',
  description: 'API RP 1111 (2009) §4.3.1.2 Eq (8) net internal pressure (MPa) and effective tension (kN). No bending.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'pass_fail', pass: 'PASS' }],
  portedFrom: ['digitalmodel.subsea.pipeline.pipeline_pressure.api_combined_loading_internal_check'],
  source: 'mcp-server/tools/pipe-combined-loading.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The first golden reference case (X65, 12.75 in OD, 0.5 in wall, operational), worked again in this batch: '
        + 'Pb = 0.90 x (448.16 + 530.9) x 0.0127 / 0.31115 = 35.965 MPa, Ty = 448.16 x pi x 0.31115 x 0.0127 = 5563.608 kN, '
        + 'sqrt((20 / 35.965)^2 + (500 / 5563.608)^2) = 0.5633 and utilisation 0.5633 / 0.90 = 0.6259, PASS, the tool values. '
        + 'Equation (8) was read in API RP 1111, 2009 edition, Section 4.3.1.2 (review basis of the golden case). No published worked example is pinned.',
    },
    known_limits: [
      'Equation (8) only: the burst check (Section 4.3.1), the effective tension limit (Section 4.3.1.1) and bending with net external pressure (Section 4.3.2.2) are separate, so a PASS here does not clear the pipe.',
      'No bending term: a moment present with the pressure and tension is not counted, so the utilisation is low by its share.',
      'Wall thickness and strengths are used as given, with no corrosion, mill tolerance or temperature derating taken off.',
    ],
  },
  // Issue #374 record: review_basis in the mcp-golden fixture pipe_combined_loading.json.
  // Sections 4.3.1.2 and 4.6.3 were read in the 2009 edition.
  editionBasis: require('./common').followsEdition('API RP 1111', '2009'),
  example: {
    outside_diameter_m: 0.32385, wall_thickness_m: 0.0127, smys_mpa: 448.16, smts_mpa: 530.9,
    internal_pressure_mpa: 20, external_pressure_mpa: 0, effective_tension_kn: 500, load_condition: 'operational',
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: {
      text: 'combined pipe loads',
      intro: 'check a pipe for combined pressure and tension',
    },
    page: {
      summary:
        'Utilisation and PASS or FAIL for net internal pressure combined with effective tension at one '
        + 'pipe section. The limit is 0.90 for operational loads and 0.96 for extreme and hydrotest '
        + 'loads. Bending moment and net external pressure are not covered.',
      basis: 'API RP 1111 (2009) Section 4.3.1.2, Equation (8)',
      example:
        'A pipe has a 0.32385 m outside diameter, a 0.0127 m wall, SMYS of 448.16 MPa and SMTS of '
        + '530.9 MPa. The internal pressure is 20 MPa, the external pressure is 0 MPa and the effective '
        + 'tension is 500 kN. Does it meet the API RP 1111 combined load limit for operational loads?',
    },
  },
};
