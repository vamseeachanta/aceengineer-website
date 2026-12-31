'use strict';

// Port of digitalmodel.subsea.pipeline.pipeline_pressure.dnv_burst_resistance and
// dnv_maop, in the Section 5 burst form of digitalmodel PR #5088 (issue #4636 item 1).
// Safety class resistance factors, alpha_U and alpha_spt are the digitalmodel module constants.
// The system pressure test in class low is digitalmodel dnv_containment_resistance_factor.
const { SITE, RefusedInput, followsEdition } = require('./common');
const { atMost, below } = require('../limits');
const { PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, SMTS_MPA, internalPressure, pressureInKsi } = require('../unit-check');
const { CODE_VALUES_SCHEMA, CANNOT_REPRESENT, suppliedValues } = require('../code-values');

const GAMMA_SC = { low: 1.046, normal: 1.138, high: 1.308 };
// DNV-OS-F101 (2013) Table 5-3 note 2: in class low the system pressure test, 3 % above the incidental pressure, governs.
const ALPHA_SPT_LOW = 1.03;
const GAMMA_M = 1.15;
const GAMMA_INC = 1.1;
const ALPHA_U = 0.96;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outside_diameter_m', 'wall_thickness_m', 'smys_mpa', 'smts_mpa', 'safety_class'],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.01, maximum: 5, description: '[m]' },
    wall_thickness_m: { type: 'number', minimum: 0.001, maximum: 0.25, description: 't < D/2 [m]' },
    smys_mpa: { type: 'number', minimum: 1, maximum: 2000, description: '[MPa]' },
    smts_mpa: { type: 'number', minimum: 1, maximum: 2000, description: '≥ SMYS [MPa]' },
    safety_class: { enum: ['low', 'normal', 'high'], description: 'Factors 1.046, 1.138, 1.308. Low test governs at 1.07738.' },
    fabrication_tolerance_pct: {
      type: 'number', minimum: 0, maximum: 50,
      description: 'Negative, default 0 [% of nominal wall]',
    },
    corrosion_allowance_m: { type: 'number', minimum: 0, maximum: 0.05, description: 'Default 0 [m]' },
    temperature_derating_mpa: {
      type: 'number', minimum: 0, maximum: 500,
      description: 'Both strengths, default 0 [MPa]',
    },
    design_pressure_mpa: {
      type: 'number', minimum: 0, maximum: 200,
      description: '[MPa]',
    },
    code_values: CODE_VALUES_SCHEMA,
  },
};

/** Our factors. gamma_sc depends on the safety class, and the factor for the system pressure test is used in class low only. */
const ourFactors = sc => ({
  ...(sc ? { gamma_sc: GAMMA_SC[sc] } : {}),
  ...(sc === 'low' ? { system_pressure_test_factor: ALPHA_SPT_LOW } : {}),
  gamma_m: GAMMA_M,
  gamma_inc: GAMMA_INC,
  alpha_u: ALPHA_U,
});

const opt = (v, fallback) => (v === undefined ? fallback : v);

function crossCheck(args) {
  if (args.outside_diameter_m <= 2 * args.wall_thickness_m) {
    return 'outside_diameter_m must exceed twice wall_thickness_m';
  }
  if (below(args.smts_mpa, args.smys_mpa)) return 'smts_mpa must be at least smys_mpa';
  const t1 = args.wall_thickness_m * (1 - opt(args.fabrication_tolerance_pct, 0) / 100) - opt(args.corrosion_allowance_m, 0);
  if (!(t1 > 0)) return 'wall_thickness_m after fabrication_tolerance_pct and corrosion_allowance_m must be positive';
  if (opt(args.temperature_derating_mpa, 0) >= args.smys_mpa) return 'temperature_derating_mpa must be less than smys_mpa';
  return null;
}

const unitChecks = [
  PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, SMTS_MPA, internalPressure('design_pressure_mpa'),
  pressureInKsi({
    field: 'design_pressure_mpa', use: r => r.design_pressure_to_maop, of: 'the MAOP', compute, verdict: ['design_pressure_within_maop', true],
  }),
  {
    field: 'fabrication_tolerance_pct', unit: 'percent', low: 1, high: 20,
    basis: 'mill tolerances on wall thickness are ordinarily 5 to 15 %',
    hint: 'A tolerance given as a fraction must be multiplied by 100: 0.125 is 12.5 percent.',
  },
];

function compute(args) {
  const { outside_diameter_m: d, wall_thickness_m: t, safety_class: sc } = args;
  const tol = opt(args.fabrication_tolerance_pct, 0);
  const corr = opt(args.corrosion_allowance_m, 0);
  const derate = opt(args.temperature_derating_mpa, 0);
  const code = { ...ourFactors(sc), ...suppliedValues(args) };

  // dnv_burst_resistance
  const fy = (args.smys_mpa - derate) * code.alpha_u;
  const fu = (args.smts_mpa - derate) * code.alpha_u;
  const fcb = Math.min(fy, fu / 1.15);
  const t1 = t * (1.0 - tol / 100.0) - corr;
  const pb = 2.0 * t1 / (d - t1) * fcb * 2.0 / Math.sqrt(3.0);
  // dnv_maop
  const resistanceFactor = sc === 'low' ? code.gamma_sc * code.system_pressure_test_factor : code.gamma_sc;
  const maop = pb / (code.gamma_inc * code.gamma_m * resistanceFactor);

  const result = {
    burst_resistance_mpa: pb,
    maop_mpa: maop,
    t1_m: t1,
    f_cb_mpa: fcb,
    gamma_sc: code.gamma_sc,
    resistance_factor: resistanceFactor,
    governing_limit: sc === 'low' && code.system_pressure_test_factor > 1 ? 'system_pressure_test' : 'pressure_containment',
    d_over_t: d / t,
  };
  if (args.design_pressure_mpa !== undefined) {
    result.design_pressure_to_maop = args.design_pressure_mpa / maop;
    result.design_pressure_within_maop = atMost(args.design_pressure_mpa, maop);
  }
  const numbers = Object.values(result).filter(v => typeof v === 'number');
  if (!numbers.every(Number.isFinite) || pb <= 0) {
    throw new RefusedInput('D/t or burst resistance falls outside the numeric range of this screen');
  }
  return {
    result,
    method: 'Burst resistance p_b(t1) = 2 t1 / (D - t1) f_cb 2 / sqrt(3), with t1 = t (1 - tol/100) - t_corr, '
      + 'f_cb = min(f_y, f_u / 1.15), f_y = (SMYS - f_temp) alpha_U, f_u = (SMTS - f_temp) alpha_U and alpha_U = 0.96. '
      + 'MAOP = p_b / (gamma_inc gamma_m k) with gamma_inc = 1.1, gamma_m = 1.15 and k = gamma_SC for the normal and high classes. '
      + 'For the low class k = 1.03 gamma_SC, because the system pressure test governs.',
    references: ['DNV-OS-F101 (October 2013) Section 5, pressure containment, the edition checked (the later DNV-ST-F101 was not checked), as implemented by digitalmodel dnv_burst_resistance and dnv_maop'],
    citations: [{
      code_id: 'dnv-os-f101', publisher: 'DNV', revision: '2013-10',
      section: 'Sec. 5 B200, C200, C300 and D200, equations (5.4) to (5.9), Tables 5-2, 5-3, 5-4, 5-6 and 5-9; Sec. 3, Table 3-1',
      note: sc === 'low'
        ? 'Checked against the October 2013 edition of DNV-OS-F101, the earlier number of DNV-ST-F101. The system pressure test governs the low '
          + 'safety class (Table 5-3, note 2).'
        : 'Checked against the October 2013 edition of DNV-OS-F101, the earlier number of DNV-ST-F101. That edition calls the normal class medium.',
    }, {
      code_id: 'dnv-st-f101', publisher: 'DNV', revision: null, section: '5 (pressure containment)',
      note: 'The standard now in force. Its text was not checked for this tool.',
    }],
    assumptions: [
      'MAOP credits no external pressure: it is the internal pressure at which gamma_inc p_d equals p_b / (gamma_m k) with p_e = 0.',
      `resistance_factor is k. MAOP is burst_resistance_mpa divided by gamma_inc gamma_m k = ${code.gamma_inc} × ${code.gamma_m} × `
        + `${Number(resistanceFactor.toPrecision(6))} = ${Number((code.gamma_inc * code.gamma_m * resistanceFactor).toPrecision(6))}, not by resistance_factor alone.`,
      'alpha_U = 0.96 applies to both SMYS and SMTS. The factors are the digitalmodel module constants.',
      'The 3 % for the system pressure test is the minimum increase stated for the low class. The material strength factor of 1.00 that the '
        + 'edition allows for the test itself is not credited. A system test that was waived or held at a lower pressure needs its own check.',
      'The tool does not check collapse, propagating buckling, combined loading or the mill pressure test.',
    ],
    validity_range: [
      'Steel pipe with D > 2t, SMTS >= SMYS and a positive wall after tolerance and corrosion allowance.',
      'Tool limits are 0.01 to 5 m outside diameter, 0.001 to 0.25 m wall thickness, 1 to 2000 MPa for each strength, '
        + '0 to 50 % fabrication tolerance, 0 to 0.05 m corrosion allowance, 0 to 500 MPa de-rating and 0 to 200 MPa design pressure.',
    ],
    warnings: [],
  };
}

// What a user may supply from another edition (see ../code-values.js).
const FACTOR = 'partial factors are ordinarily a little above 1';
const CRITERIA = 'in the chapter on design criteria';
const codeValues = {
  standard: 'DNV-OS-F101, the earlier number of DNV-ST-F101',
  edition: () => '2013-10',
  ours: ({ safety_class: sc }) => ourFactors(sc),
  oursNeeds: 'the safety class',
  fields: [
    {
      field: 'gamma_sc', unit: 'dimensionless', meaning: 'Safety class resistance factor for pressure containment, for the safety class of the pipe',
      stands: `Table of safety class resistance factors, ${CRITERIA}`, low: 1, high: 1.4, basis: FACTOR, min: 1, max: 3,
    },
    {
      field: 'system_pressure_test_factor', unit: 'dimensionless',
      meaning: 'Factor for the system pressure test that multiplies gamma_sc, in the low safety class only. 1 means that the test adds nothing',
      stands: 'Notes to the table of safety class resistance factors, or the section on the system pressure test',
      low: 1, high: 1.1, basis: FACTOR, min: 1, max: 2,
      when: args => args.safety_class === undefined || args.safety_class === 'low',
      unless: `used only in safety class low. A test that governs another class is another formula. ${CANNOT_REPRESENT}`,
    },
    {
      field: 'gamma_m', unit: 'dimensionless', meaning: 'Material resistance factor', stands: `Table of material resistance factors, ${CRITERIA}`,
      low: 1, high: 1.3, basis: FACTOR, min: 1, max: 3,
    },
    {
      field: 'gamma_inc', unit: 'dimensionless', meaning: 'Load factor on pressure: the ratio of incidental pressure to design pressure',
      stands: 'Section on design and incidental pressure, in the chapter on loads or design principles', low: 1, high: 1.15, basis: FACTOR, min: 1, max: 2,
    },
    {
      field: 'alpha_u', unit: 'dimensionless', meaning: 'Material strength factor that multiplies the yield and the tensile strength',
      stands: `Table of material strength factors, ${CRITERIA}`, low: 0.9, high: 1, basis: 'strength factors of line pipe', above: 0, max: 1,
    },
  ],
  compared: ['maop_mpa', 'burst_resistance_mpa', 'design_pressure_to_maop'],
  formulas: 'p_b = 2 t1 / (D - t1) f_cb 2 / sqrt(3) and MAOP = p_b / (gamma_inc gamma_m gamma_sc). In class low the system pressure test factor '
    + 'multiplies gamma_sc.',
  kept: ['The tensile strength is divided by 1.15 in f_cb = min(f_y, f_u / 1.15).', 'No external pressure is credited.'],
};

module.exports = {
  name: 'pipe_pressure_containment_dnv',
  title: 'Pipe pressure containment (DNV-OS-F101)',
  description: 'DNV-OS-F101 Section 5 burst resistance and MAOP (MPa) by safety class. No external pressure credit. See code_values_needed.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  codeValues,
  verdicts: [{ field: 'design_pressure_within_maop', pass: true }],
  portedFrom: [
    'digitalmodel.subsea.pipeline.pipeline_pressure.dnv_burst_resistance',
    'digitalmodel.subsea.pipeline.pipeline_pressure.dnv_maop',
    'digitalmodel.subsea.pipeline.pipeline_pressure.dnv_containment_resistance_factor',
  ],
  source: 'mcp-server/tools/pipe-pressure-containment-dnv.js',
  links: { related_demo: `${SITE}/demos/wall-thickness.html` },
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand calculations of the golden cases (the website golden fixture pipe_pressure_containment_dnv.json), equal to '
        + 'digitalmodel dnv_burst_resistance and dnv_maop in parity; the 62.0665 MPa burst resistance is also pinned in digitalmodel '
        + 'test_pipeline_pressure.py::TestDnvBurstResistance::test_hand_value_x65_12_inch. The form, factors and class results were read '
        + 'against DNV-OS-F101 (October 2013) Sec. 5 C300 and D200 and Tables 5-2 to 5-9 (issue #374). Hand checks worked again in this batch: '
        + 'D 0.3239 m, t 0.01905 m, SMYS 448 MPa, SMTS 531 MPa: f_cb = min(430.08, 443.270) = 430.08 MPa, p_b = 62.0665 MPa, '
        + 'MAOP (normal) = 62.0665 / (1.1 x 1.15 x 1.138) = 43.1146 MPa; with 12.5 % tolerance and 3 mm corrosion, t1 = 0.01366875 m, '
        + 'p_b = 43.7615 MPa, MAOP (normal) 30.3990 MPa (25 MPa gives 0.8224), MAOP (low, x 1.03 system test) 32.1094 MPa against '
        + '33.0727 MPa without the test. No published worked example with these inputs has been compared.',
    },
    known_limits: [
      'Pressure containment only: collapse, propagating buckling, combined loading and the mill pressure test are not checked, so a PASS here does not cover a pipe that fails one of them.',
      'No external pressure is credited, so the MAOP of a pipe in deep water is lower than with the credit for p_e.',
      'Low class: the material strength factor of 1.00 that the edition allows for the system pressure test is not credited, so the low-class MAOP is lower than with that credit.',
      'Checked against DNV-OS-F101 (October 2013) only; the DNV-ST-F101 edition now in force was not read, and a difference from it is not known in either direction.',
    ],
  },
  // Issue #374 record: review_basis in the mcp-golden fixture pipe_pressure_containment_dnv.json.
  // Section 5 B200, C200, C300 and D200 were read in DNV-OS-F101, October 2013, the earlier number of DNV-ST-F101.
  editionBasis: followsEdition('DNV-OS-F101', '2013-10', 'DNV-ST-F101'),
  example: {
    outside_diameter_m: 0.3239, wall_thickness_m: 0.01905, smys_mpa: 448, smts_mpa: 531, safety_class: 'normal',
    fabrication_tolerance_pct: 12.5, corrosion_allowance_m: 0.003, design_pressure_mpa: 25,
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: {
      text: 'DNV pressure containment',
      intro: 'check DNV pressure containment',
    },
    page: {
      summary:
        'Burst resistance p<sub>b</sub>(t<sub>1</sub>) in MPa after fabrication tolerance, corrosion '
        + 'allowance and temperature de-rating, and MAOP for the low, normal or high safety class. '
        + 'In the low class the system pressure test governs and is included. With '
        + 'a design pressure, the result adds its ratio to MAOP. No external pressure is credited. Use '
        + 'it beside <code>pipe_burst</code> to compare the two codes for one pipe.',
      basis: 'DNV-OS-F101 (October 2013) Section 5 as implemented by digitalmodel; the later DNV-ST-F101 was not checked',
      example:
        'For an X65 pipe with an outside diameter of 0.3239 m and a 0.01905 m wall (SMYS 448 MPa, SMTS '
        + '531 MPa), what is the DNV-OS-F101 burst resistance and MAOP in the normal safety class with a '
        + '12.5% fabrication tolerance and a 3 mm corrosion allowance? Is a 25 MPa design pressure '
        + 'within MAOP?',
    },
  },
};
