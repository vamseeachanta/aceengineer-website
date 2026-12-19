'use strict';

// Port of digitalmodel.subsea.pipeline.pipeline_pressure.api_combined_loading_external_check,
// with api_collapse_pressure and api_ovality_reduction_factor. The elastic modulus (207000 MPa)
// and the Poisson ratio (0.3) are the digitalmodel values.
const { RefusedInput } = require('./common');
const { atMost, exceeds } = require('../limits');
const { PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, externalPressure, otherReading } = require('../unit-check');

const E = 207000;
const NU = 0.3;
const COLLAPSE_FACTORS = { seamless: 0.7, erw: 0.7, dsaw: 0.6 };
const BENDING_FACTORS = { installation: 3.33, in_place: 2.0 };
const MAX_D_OVER_T = 50;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'outside_diameter_m', 'wall_thickness_m', 'smys_mpa', 'external_pressure_mpa', 'internal_pressure_mpa',
    'bending_strain_percent', 'ovality_percent', 'manufacturing', 'load_condition',
  ],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.01, maximum: 5, description: 'Pipe outside diameter D [m]' },
    wall_thickness_m: { type: 'number', minimum: 0.001, maximum: 0.25, description: 'Wall thickness t [m]. D/t must not exceed 50' },
    smys_mpa: { type: 'number', minimum: 1, maximum: 2000, description: 'Specified minimum yield strength [MPa]' },
    external_pressure_mpa: { type: 'number', minimum: 0, maximum: 1000, description: 'External hydrostatic pressure Po at the section [MPa]' },
    internal_pressure_mpa: { type: 'number', minimum: 0, maximum: 1000, description: 'Lowest internal pressure Pi that acts with the external pressure [MPa], at most the external pressure. 0 for an empty pipe' },
    bending_strain_percent: { type: 'number', minimum: 0, maximum: 10, description: 'Largest bending strain in the pipe [percent], with any strain concentration included. 0.15 means a strain of 0.0015' },
    ovality_percent: { type: 'number', minimum: 0, maximum: 10, description: 'Ovality (Dmax - Dmin) / (Dmax + Dmin) [percent]. 0.5 means 0.005' },
    manufacturing: { enum: Object.keys(COLLAPSE_FACTORS), description: 'Pipe manufacture that sets the collapse factor: seamless 0.7, erw 0.7, dsaw (cold expanded) 0.6' },
    load_condition: { enum: Object.keys(BENDING_FACTORS), description: 'Condition that sets the bending safety factor: installation 3.33, in_place 2.0' },
  },
};

function crossCheck(args) {
  if (args.outside_diameter_m <= 2 * args.wall_thickness_m) {
    return 'outside_diameter_m must exceed twice wall_thickness_m';
  }
  if (exceeds(args.outside_diameter_m / args.wall_thickness_m, MAX_D_OVER_T)) {
    return 'outside_diameter_m / wall_thickness_m must not exceed 50, the limit of Equation (13)';
  }
  if (exceeds(args.internal_pressure_mpa, args.external_pressure_mpa)) {
    return 'internal_pressure_mpa must be at most external_pressure_mpa. Net internal pressure needs a burst check';
  }
  return null;
}

const unitChecks = [
  PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, externalPressure('external_pressure_mpa'),
  {
    field: 'bending_strain_percent', unit: 'percent', low: 0.01, high: 3,
    basis: 'steel yields near 0.2 %, S-lay stays below about 0.5 % and reeling reaches 2 to 3 %',
    hint: 'A strain given as a fraction must be multiplied by 100: 0.0015 is 0.15 percent.',
  },
  // 0.02 is an ordinary percentage in service and an ordinary fraction in reeling, where 2 to 3 % is reached.
  otherReading({
    field: 'bending_strain_percent', unit: 'percent', other: 'as a fraction', factor: 100, upTo: 0.03, compute, verdict: ['pass_fail', 'PASS'],
  }),
  {
    field: 'ovality_percent', unit: 'percent', low: 0.05, high: 3,
    basis: 'line pipe is delivered with about 0.1 to 1.5 % out-of-roundness',
    hint: 'An ovality given as a fraction must be multiplied by 100: 0.005 is 0.5 percent.',
  },
];

function compute(args) {
  const { outside_diameter_m: d, wall_thickness_m: t, smys_mpa: smys } = args;
  const yieldPressure = 2 * smys * (t / d);
  const elasticPressure = 2 * E * (t / d) ** 3 / (1 - NU ** 2);
  const collapse = yieldPressure * elasticPressure / Math.sqrt(yieldPressure ** 2 + elasticPressure ** 2);
  const reduction = 1 / (1 + 20 * (args.ovality_percent / 100));
  const bucklingStrain = t / (2 * d);
  const safetyFactor = BENDING_FACTORS[args.load_condition];
  const collapseFactor = COLLAPSE_FACTORS[args.manufacturing];
  const bendingRatio = safetyFactor * (args.bending_strain_percent / 100) / bucklingStrain;
  const pressureRatio = (args.external_pressure_mpa - args.internal_pressure_mpa) / (collapseFactor * collapse);
  const utilisation = (bendingRatio + pressureRatio) / reduction;
  if (![utilisation, collapse, reduction].every(Number.isFinite) || collapse <= 0) {
    throw new RefusedInput('The combined bending and pressure ratio falls outside the numeric range of this screen');
  }
  return {
    result: {
      pass_fail: atMost(utilisation, 1) ? 'PASS' : 'FAIL',
      utilisation,
      bending_ratio: bendingRatio,
      pressure_ratio: pressureRatio,
      ovality_reduction_factor: reduction,
      collapse_pressure_mpa: collapse,
      pure_bending_buckling_strain_percent: bucklingStrain * 100,
      bending_safety_factor: safetyFactor,
      collapse_factor: collapseFactor,
    },
    method: 'f ε / εb + (Po - Pi) / (fc Pc) <= g, with εb = t / (2D) and g = 1 / (1 + 20 δ) for ovality δ. '
      + 'Pc = Py Pe / sqrt(Py² + Pe²), Py = 2 SMYS (t/D) and Pe = 2 E (t/D)³ / (1 - ν²), with E = 207000 MPa and ν = 0.3. '
      + 'f is 3.33 for installation and 2.0 in place. fc is 0.7 for seamless and ERW pipe and 0.6 for DSAW pipe. '
      + 'Utilisation is the left side divided by g.',
    references: [
      'API RP 1111 (2009) Section 4.3.2.2, Equations (13) to (15) (bending with external pressure)',
      'API RP 1111 (2009) Section 4.3.2.1, Equations (10) to (12) (collapse pressure)',
      'API RP 1111 (2009) Annex D, D.4 (safety factors 3.33 and 2.0 in the worked example)',
      'API RP 1111 errata, May 2011 (collapse factor of Equation (13))',
    ],
    citations: [{
      code_id: 'api-rp-1111-4t', publisher: 'API', revision: '2009', section: '4.3.2.2, equation (13)',
      wiki_path: 'wikis/pipeline-engineering/wiki/standards/api-rp-1111-4t.md',
      source_sibling: 'generic',
      note: 'Clause, factors and worked example checked against the 2009 edition and its May 2011 errata. Later editions were not checked.',
    }],
    assumptions: [
      'The collapse factor is the value printed in the 2009 edition. The May 2011 errata replaces it with fo / g, which lowers '
        + 'the pressure term. The utilisation here is therefore equal to or higher than the errata value.',
      'The bending safety factors are those of the Annex D example. Section 4.3.2.2 suggests 2.0 for both conditions and leaves '
        + 'the choice to the designer.',
      'The calculation uses the supplied wall thickness and strength without deductions or derating.',
    ],
    validity_range: [
      'External pressure at or above internal pressure, and D/t up to 50, the limit given for Equation (13).',
      'A PASS also meets the collapse check of Section 4.3.2.1, Equation (9), for the same pressures. Axial tension is not in '
        + 'the equation. Propagating buckling (Section 4.3.2.3) is a separate check and is not made here.',
      'Tool limits are 0.01 to 5 m outside diameter, 0.001 to 0.25 m wall thickness, 1 to 2000 MPa SMYS, 0 to 1000 MPa for each '
        + 'pressure and 0 to 10 percent for strain and ovality.',
    ],
    warnings: args.ovality_percent === 0
      ? ['Ovality is zero, so the result has no reduction for an out-of-round pipe.'] : [],
  };
}

module.exports = {
  name: 'pipe_bending_external_pressure',
  title: 'Pipe bending with external pressure check (API RP 1111)',
  description:
    'Check one pipe section for buckling under bending strain combined with net external pressure, with API RP 1111 (2009) '
    + 'Section 4.3.2.2, Equation (13). Returns the utilisation and PASS or FAIL, with the collapse pressure in MPa and the buckling '
    + 'strain under pure bending in percent. Covers D/t up to 50. Net internal pressure is refused, and axial tension and propagating '
    + 'buckling are not covered. '
    + 'Supply diameter and wall thickness in m, SMYS and pressures in MPa, strain and ovality in percent, how the '
    + 'pipe was made and the load condition. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'pass_fail', pass: 'PASS' }],
  portedFrom: [
    'digitalmodel.subsea.pipeline.pipeline_pressure.api_combined_loading_external_check',
    'digitalmodel.subsea.pipeline.pipeline_pressure.api_collapse_pressure',
    'digitalmodel.subsea.pipeline.pipeline_pressure.api_ovality_reduction_factor',
  ],
  source: 'mcp-server/tools/pipe-bending-external-pressure.js',
  links: {},
  // Issue #374 record: review_basis in tests/js/fixtures/mcp-golden/pipe_bending_external_pressure.json.
  // Section 4.3.2.2 was read in the 2009 edition with its May 2011 errata.
  editionBasis: require('./common').followsEdition('API RP 1111', '2009'),
  example: {
    outside_diameter_m: 0.219075, wall_thickness_m: 0.022225, smys_mpa: 482.633, external_pressure_mpa: 12.2589,
    internal_pressure_mpa: 0, bending_strain_percent: 0.15, ovality_percent: 0.5, manufacturing: 'seamless', load_condition: 'installation',
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    instructions: {
      text: 'API RP 1111 pipe bending with external pressure check',
    },
    label: {
      text: 'pipe bending with external pressure',
      intro: 'check a pipe for bending with external pressure',
    },
    page: {
      summary:
        'Utilisation and PASS or FAIL for bending strain combined with net external pressure at one '
        + 'pipe section, with the collapse pressure. Covers D/t up to 50. Net internal pressure, axial '
        + 'tension and propagating buckling are not covered.',
      basis: 'API RP 1111 (2009) Section 4.3.2.2, Equation (13)',
      example:
        'Check a seamless pipe for buckling under bending with external pressure during installation. '
        + 'It has an outside diameter of 0.219075 m, a wall of 0.022225 m, SMYS of 482.633 MPa and '
        + 'ovality of 0.5 percent. The external pressure is 12.2589 MPa, the internal pressure is 0 MPa '
        + 'and the bending strain is 0.15 percent. Does it meet API RP 1111?',
    },
  },
};
