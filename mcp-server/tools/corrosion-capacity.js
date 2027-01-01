'use strict';

// Port of digitalmodel.asset_integrity.dnv_rp_f101.dnv_f101_single_defect.
const { SITE, RefusedInput, digitalmodelExample } = require('./common');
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
    outside_diameter_in: { type: 'number', minimum: 0.4, maximum: 200, description: '[in]' },
    wall_thickness_in: { type: 'number', minimum: 0.04, maximum: 10, description: 't < D/2 [in]' },
    defect_depth_in: { type: 'number', minimum: 0, maximum: 8.5, description: 'Max 0.85 t [in]' },
    defect_length_in: { type: 'number', minimum: 0, maximum: 1000, description: 'Axial, positive if depth > 0 [in]' },
    smts_psi: { type: 'number', minimum: 1000, maximum: 300000, description: 'Ambient, max 90650 [psi]' },
    pipe_temperature_c: {
      type: 'number', minimum: -50, maximum: 200,
      description: 'Peak [degC]',
    },
    smts_reduction_psi: {
      type: 'number', minimum: 0, maximum: 300000,
      description: 'Required above 50 degC, no default [psi]',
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
    }, digitalmodelExample('corrosion_capacity')],
    assumptions: [
      'd_over_t is the defect depth divided by the wall thickness (d/t), not the diameter-to-wall ratio D/t of the other pipe tools.',
      'One isolated longitudinal corrosion defect in carbon steel pipe under internal pressure alone. Plastic collapse governs.',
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
    warnings: ['Do not use this pressure if brittle fracture could govern. Check material toughness at the minimum operating temperature.'],
  };
}

module.exports = {
  name: 'corrosion_capacity',
  title: 'Remaining burst capacity of corroded pipe (DNV-RP-F101 Part B)',
  description: 'Unfactored remaining burst capacity (psi), DNV-RP-F101 Part B. Carbon steel through X80, plastic collapse only. One axial defect, d/t ≤ 0.85.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.asset_integrity.dnv_rp_f101.dnv_f101_single_defect'],
  source: 'mcp-server/tools/corrosion-capacity.js',
  links: { related_demo: `${SITE}/demos/wall-thickness.html` },
  // Issue #374 record: review_basis in the mcp-golden fixture corrosion_capacity.json.
  // Part B, Section 8.2, was read in the October 2010 edition.
  editionBasis: require('./common').followsEdition('DNV-RP-F101', '2010-10'),
  example: { outside_diameter_in: 30, wall_thickness_in: 0.375, defect_depth_in: 0.15, defect_length_in: 8, smts_psi: 66700, pipe_temperature_c: 20 },
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand calculation of the golden X52 case (the website golden fixture corrosion_capacity.json), equal to digitalmodel '
        + 'dnv_f101_single_defect in parity and to digitalmodel test_dnv_rp_f101.py::test_hand_calc_golden. Worked again in this batch: '
        + 'D 30 in, t 0.375 in, d 0.15 in, L 8 in, SMTS 66,700 psi: Q = sqrt(1 + 0.31 x 64 / 11.25) = 1.6624, intact 2 x 0.375 x 66,700 / 29.625 '
        + '= 1688.6 psi, capacity 1688.6 x 0.6 / (1 - 0.4 / 1.6624) = 1334.2 psi; with a 4351 psi temperature reduction 1247.2 psi. '
        + 'Part B 8.2 step 1, 1.8 and 2.6 were read in the October 2010 edition (issue #374); its Appendix B Example 6 is not pinned as a golden case.',
    },
    known_limits: [
      'Unfactored capacity: no usage factor and no allowable pressure; the result is not a pass for operation.',
      'One isolated longitudinal defect under internal pressure alone: interacting defects, circumferential defects and combined loads are not covered.',
      'Nominal dimensions: measurement uncertainty and corrosion growth are not applied, so a measured depth below the true depth overstates the capacity.',
      'Checked against the October 2010 edition only; later editions were not compared.',
    ],
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 12,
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
