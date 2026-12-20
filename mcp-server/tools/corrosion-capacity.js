'use strict';

// Port of digitalmodel.asset_integrity.dnv_rp_f101.dnv_f101_single_defect.
const { SITE, RefusedInput } = require('./common');
const { atLeast, exceeds } = require('../limits');

// DNV-RP-F101 (October 2010) 1.8 excludes grades above X80, whose SMTS is 625 MPa = 90,649 psi (API 5L).
const MAX_SMTS_PSI = 90650;
// 2.6 of the same edition: the tensile strength is reduced for temperature above 50 degC.
const REDUCTION_START_C = 50;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outside_diameter_in', 'wall_thickness_in', 'defect_depth_in', 'defect_length_in', 'smts_psi', 'pipe_temperature_c'],
  properties: {
    outside_diameter_in: { type: 'number', minimum: 0.4, maximum: 200, description: 'Pipe outside diameter D [in]' },
    wall_thickness_in: { type: 'number', minimum: 0.04, maximum: 10, description: 'Nominal wall thickness t [in], less than half D' },
    defect_depth_in: { type: 'number', minimum: 0, maximum: 8.5, description: 'Maximum corrosion depth d [in], at most 0.85 t' },
    defect_length_in: { type: 'number', minimum: 0, maximum: 1000, description: 'Axial defect length L [in], positive for nonzero depth' },
    smts_psi: { type: 'number', minimum: 1000, maximum: 300000, description: 'Specified minimum tensile strength of the grade at room temperature [psi]. Grades above X80 (90,650 psi) are refused' },
    pipe_temperature_c: {
      type: 'number', minimum: -50, maximum: 200,
      description: 'Highest pipe temperature at the defect [degC]. Above 50 degC smts_reduction_psi is required',
    },
    smts_reduction_psi: {
      type: 'number', minimum: 0, maximum: 300000,
      description: 'Reduction of the tensile strength at that temperature [psi], from data for the pipe material. '
        + 'Required above 50 degC, with no default. The tool subtracts it from smts_psi',
    },
  },
};

function crossCheck(args) {
  if (args.outside_diameter_in <= 2 * args.wall_thickness_in) {
    return 'outside_diameter_in must exceed twice wall_thickness_in';
  }
  if (args.defect_depth_in > 0 && args.defect_length_in === 0) {
    return 'defect_length_in must be positive when defect_depth_in is positive';
  }
  if (exceeds(args.smts_psi, MAX_SMTS_PSI)) {
    return 'smts_psi must be at most 90,650 psi: line pipe grades above X80 are outside the scope of DNV-RP-F101 (2010, 1.8)';
  }
  if (exceeds(args.pipe_temperature_c, REDUCTION_START_C) && !(args.smts_reduction_psi > 0)) {
    return 'smts_reduction_psi above 0 is required for a pipe_temperature_c above 50 degC: the tensile strength is reduced for temperature '
      + '(DNV-RP-F101, 2010, 2.6). Ask for the value for the pipe material; there is no default';
  }
  if (args.smts_reduction_psi !== undefined && atLeast(args.smts_reduction_psi, args.smts_psi)) {
    return 'smts_reduction_psi must be less than smts_psi';
  }
  return null;
}

const unitChecks = [
  {
    field: 'outside_diameter_in', unit: 'in', low: 0.8, high: 60,
    basis: 'NPS 1/2 is 0.84 in and NPS 60 is 60 in',
    hint: 'A diameter in mm must be divided by 25.4.',
    rule: true,
  },
  {
    field: 'wall_thickness_in', unit: 'in', low: 0.06, high: 4,
    basis: 'NPS 1/2 Schedule 5 pipe has a 0.065 in wall and the heaviest line pipe about 4 in',
    hint: 'A wall in mm must be divided by 25.4.',
    rule: true,
  },
  {
    field: 'smts_psi', unit: 'psi', low: 45000, high: MAX_SMTS_PSI,
    basis: 'API 5L Grade A25 is 45,000 psi and Grade X80 is 90,600 psi',
    hint: 'A strength in MPa must be multiplied by 145 and in ksi by 1000.',
  },
];

function compute({ outside_diameter_in: D, wall_thickness_in: t, defect_depth_in: d, defect_length_in: L, smts_psi: smts,
  smts_reduction_psi: reduction = 0 }) {
  const depthRatio = d / t;
  // Python flags deeper defects but still evaluates the equation. Refuse before calculating pressure.
  if (exceeds(depthRatio, 0.85)) {
    throw new RefusedInput('defect_depth_in / wall_thickness_in (d/t) must be at most 0.85');
  }
  const Q = Math.sqrt(1 + 0.31 * (L / Math.sqrt(D * t)) ** 2);
  const strength = smts - reduction;
  const intact = 2 * t * strength / (D - t);
  const result = {
    capacity_pressure_psi: intact * (1 - depthRatio) / (1 - depthRatio / Q),
    intact_pressure_psi: intact,
    d_over_t: depthRatio,
    Q,
    tensile_strength_used_psi: strength,
  };
  if (!Object.values(result).every(Number.isFinite) || result.capacity_pressure_psi <= 0) {
    throw new RefusedInput('Relative depth, length correction or pressure falls outside the numeric range of this screen');
  }
  return {
    result,
    method: 'The length correction factor is Q = sqrt(1 + 0.31 (L / sqrt(D t))^2). '
      + 'The strength used is f_u = SMTS - smts_reduction_psi. '
      + 'Intact pressure is 2 t f_u / (D - t). Multiply it by (1 - d/t) / (1 - (d/t) / Q) for remaining burst capacity.',
    references: ['DNV-RP-F101 Part B (single defect, as implemented by digitalmodel dnv_f101_single_defect)',
      'DNV-RP-F101 (October 2010) 1.8 (grade limit) and 2.6 (strength reduction for temperature)'],
    citations: [{
      code_id: 'dnv-rp-f101', publisher: 'DNV', revision: '2010-10', section: 'Part B, 8.2, step 1; 1.8; 2.6',
      note: 'Single-defect failure pressure under internal pressure alone, grade limit and temperature limit. Checked against the October 2010 edition. Later editions were not checked.',
    }],
    assumptions: [
      'One isolated longitudinal corrosion defect in steel pipe under internal pressure alone.',
      'The calculation uses SMTS and the supplied dimensions without adjustments for measurement uncertainty or corrosion growth.',
      'The strength reduction for temperature is the value supplied by the user. At 50 °C or below none is needed (2.6 of the 2010 edition).',
      'No usage factor is applied. The separate digitalmodel allowable pressure calculation is excluded.',
    ],
    validity_range: [
      'D > 2t and 0 <= d/t <= 0.85. This screen excludes interacting defects, combined loads and allowable pressure checks.',
      'The tool refuses an SMTS above 90,650 psi, because the 2010 edition (1.8) excludes line pipe grades above X80. It also excludes cracks, '
        + 'cyclic loading, and corrosion combined with mechanical damage. The tool does not check these.',
      'Tool limits are 0.4 to 200 in outside diameter, 0.04 to 10 in wall thickness, 1000 to 90650 psi SMTS and -50 to 200 °C. '
        + 'Axial length is 0 to 1000 in and must be positive for nonzero depth.',
    ],
    warnings: [],
  };
}

module.exports = {
  name: 'corrosion_capacity',
  title: 'Remaining burst capacity of corroded pipe (DNV-RP-F101 Part B)',
  description:
    'Screen remaining burst capacity in psi for one isolated longitudinal corrosion defect using the digitalmodel '
    + 'implementation of DNV-RP-F101 Part B. Returns unfactored and intact pressures, relative depth d/t and length '
    + 'correction factor Q. Refuses d/t > 0.85 and grades above X80. Ask for the pipe temperature: above 50 degC the tensile strength must be '
    + 'reduced and the user supplies the reduction. '
    + 'Supply pipe diameter, wall thickness, defect depth and defect length in inches, SMTS in psi and temperature in degC. Screening '
    + 'result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.asset_integrity.dnv_rp_f101.dnv_f101_single_defect'],
  source: 'mcp-server/tools/corrosion-capacity.js',
  links: { related_demo: `${SITE}/demos/wall-thickness.html` },
  // Issue #374 record: review_basis in tests/js/fixtures/mcp-golden/corrosion_capacity.json.
  // Part B, Section 8.2, was read in the October 2010 edition.
  editionBasis: require('./common').followsEdition('DNV-RP-F101', '2010-10'),
  example: { outside_diameter_in: 30, wall_thickness_in: 0.375, defect_depth_in: 0.15, defect_length_in: 8, smts_psi: 66700, pipe_temperature_c: 20 },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 12,
    instructions: {
      rank: 10,
      text: 'DNV-RP-F101 Part B remaining burst capacity for one isolated corrosion defect',
    },
    label: {
      rank: 10,
      text: 'corrosion',
      intro: 'check remaining burst capacity after corrosion',
    },
    page: {
      rank: 9,
      summary:
        'Remaining burst capacity in psi for one isolated longitudinal corrosion defect under internal '
        + 'pressure. The tool also reports intact pressure and refuses depths above 85% of the wall '
        + 'thickness (d/t &gt; 0.85) and grades above X80. Above 50 &deg;C the user supplies the reduction of the '
        + 'tensile strength. It does not calculate allowable pressure.',
      basis: 'DNV-RP-F101 Part B as implemented by digitalmodel',
      example:
        'How much burst capacity remains in a steel pipe with a 30 in outside diameter and a 0.375 in '
        + 'wall? A single longitudinal corrosion defect is 0.15 in deep and 8 in long. Use an SMTS of '
        + '66700 psi and a pipe temperature of 20 degC, and compare the result with the intact pipe.',
    },
  },
};
