'use strict';

// Port of digitalmodel.process_piping.b31_wall_thickness.compare_b31_wall_thickness,
// which calls digitalmodel.process_piping.pressure.pressure_thickness for B31.3.
// The Python works in Pa and m; this port works in MPa and mm, which gives the same
// ratios. No edition of B31.1, B31.4 or B31.8 was checked; the B31.3 edition is not claimed.
const { RefusedInput } = require('./common');
const { atLeast, atMost, exceeds } = require('../limits');
const { readAs, short, resultFor, MPA_PER_KSI } = require('../unit-check');

const B31_1_TENSILE_DIVISOR = 3.5;
const B31_3_TENSILE_DIVISOR = 3;
const SPECIAL_CONSIDERATION_RATIO = 0.385;

const factor = (description, extra = {}) => ({
  type: 'number', exclusiveMinimum: 0, maximum: 1, ...extra, description,
});
const allowable = code => ({
  type: 'number', exclusiveMinimum: 0, maximum: 400,
  description: `${code} allowable stress S at design temperature from the code stress table [MPa]`,
});
const y = code => ({
  type: 'number', minimum: 0, maximum: 1,
  description: `${code} wall coefficient y (0.4 for ferritic steel below the creep range) [dimensionless]`,
});

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['design_pressure_mpa', 'outside_diameter_mm', 'corrosion_allowance_mm', 'mill_undertolerance_fraction'],
  properties: {
    design_pressure_mpa: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: 'Internal design pressure P, gauge [MPa]' },
    outside_diameter_mm: { type: 'number', minimum: 10, maximum: 2500, description: 'Pipe outside diameter D [mm]' },
    corrosion_allowance_mm: {
      type: 'number', minimum: 0, maximum: 25,
      description: 'Corrosion and other allowances A added to the pressure design thickness [mm]',
    },
    mill_undertolerance_fraction: {
      type: 'number', minimum: 0, maximum: 0.3,
      description: 'Negative wall tolerance of the ordered pipe, for example 0.125 for 12.5 % [dimensionless]. '
        + 'Applied to B31.1 and B31.3 only',
    },
    smys_mpa: {
      type: 'number', minimum: 100, maximum: 1000,
      description: 'Specified minimum yield strength SMYS [MPa]. Required with b31_4 or b31_8',
    },
    smts_mpa: {
      type: 'number', minimum: 150, maximum: 1200,
      description: 'Specified minimum tensile strength SMTS [MPa]. Required with b31_1 or b31_3',
    },
    b31_1: {
      type: 'object', additionalProperties: false,
      required: ['allowable_stress_mpa', 'joint_efficiency', 'weld_strength_factor', 'y'],
      description: 'ASME B31.1 power piping inputs. Omit to skip this code',
      properties: {
        allowable_stress_mpa: allowable('B31.1'),
        joint_efficiency: factor('B31.1 longitudinal joint efficiency E; use 1 where the tabulated S already includes it [dimensionless]'),
        weld_strength_factor: factor('B31.1 weld strength reduction factor W [dimensionless]'),
        y: y('B31.1'),
      },
    },
    b31_3: {
      type: 'object', additionalProperties: false,
      required: ['allowable_stress_mpa', 'quality_factor', 'weld_strength_factor', 'y'],
      description: 'ASME B31.3 process piping inputs. Omit to skip this code',
      properties: {
        allowable_stress_mpa: allowable('B31.3'),
        quality_factor: factor('B31.3 longitudinal weld joint quality factor Ej [dimensionless]'),
        weld_strength_factor: factor('B31.3 weld joint strength reduction factor W [dimensionless]'),
        y: y('B31.3'),
      },
    },
    b31_4: {
      type: 'object', additionalProperties: false,
      required: ['design_factor', 'joint_factor'],
      description: 'ASME B31.4 liquid pipeline inputs. Omit to skip this code',
      properties: {
        design_factor: factor('B31.4 design factor F, at most 0.72 [dimensionless]', { maximum: 0.72 }),
        joint_factor: factor('B31.4 longitudinal weld joint factor E [dimensionless]'),
      },
    },
    b31_8: {
      type: 'object', additionalProperties: false,
      required: ['design_factor', 'joint_factor', 'temperature_derating_factor'],
      description: 'ASME B31.8 gas pipeline inputs. Omit to skip this code',
      properties: {
        design_factor: factor('B31.8 design factor F for the location class, at most 0.80 [dimensionless]', { maximum: 0.8 }),
        joint_factor: factor('B31.8 longitudinal joint factor E [dimensionless]'),
        temperature_derating_factor: factor('B31.8 temperature derating factor T at design temperature [dimensionless]'),
      },
    },
  },
};

const DIFFERENCES = [
  'Allowable stress: B31.1 and B31.3 use a tabulated allowable stress S at design temperature '
    + '(tensile basis SMTS/3.5 and SMTS/3 respectively); B31.4 and B31.8 use SMYS times a design factor F.',
  'Location and design factor: B31.8 F depends on location class; B31.4 F is a single pipeline value.',
  'Temperature: B31.1 and B31.3 derate through S at temperature; B31.8 applies the factor T; '
    + 'B31.4 has no derating factor in this equation.',
  'Mill tolerance: B31.1 and B31.3 add the negative wall tolerance to the ordered wall; '
    + 'B31.4 and B31.8 as implemented use nominal wall.',
  'Joint efficiency: each code has its own weld joint factor for the same pipe, and B31.1 and B31.3 add '
    + 'a weld strength reduction factor W; B31.1 and B31.3 also add the term P y to the denominator.',
];

function crossCheck(args) {
  const { b31_1: c1, b31_3: c3, b31_4: c4, b31_8: c8, smys_mpa: smys, smts_mpa: smts } = args;
  if (!c1 && !c3 && !c4 && !c8) return 'supply at least one of b31_1, b31_3, b31_4 and b31_8';
  if ((c1 || c3) && smts === undefined) return 'smts_mpa is required with b31_1 or b31_3';
  if ((c4 || c8) && smys === undefined) return 'smys_mpa is required with b31_4 or b31_8';
  if (smys !== undefined && smts !== undefined && exceeds(smys, smts)) return 'smys_mpa must not exceed smts_mpa. Check that the two strengths are not swapped and are both in MPa';
  if (c1 && exceeds(c1.allowable_stress_mpa, smts / B31_1_TENSILE_DIVISOR)) {
    return `b31_1.allowable_stress_mpa must be at most SMTS/3.5 = ${(smts / B31_1_TENSILE_DIVISOR).toPrecision(4)} MPa, the B31.1 tensile basis, received ${c1.allowable_stress_mpa} MPa. Use the allowable stress from the B31.1 table for the material and temperature`;
  }
  if (c3 && exceeds(c3.allowable_stress_mpa, smts / B31_3_TENSILE_DIVISOR)) {
    return `b31_3.allowable_stress_mpa must be at most SMTS/3 = ${(smts / B31_3_TENSILE_DIVISOR).toPrecision(4)} MPa, the B31.3 tensile basis, received ${c3.allowable_stress_mpa} MPa. Use the allowable stress from the B31.3 table for the material and temperature`;
  }
  return null;
}

function checkWall(code, nominal, d) {
  if (atLeast(nominal, d / 6)) throw new RefusedInput(`${code}: the ordered wall, ${Number(nominal.toPrecision(4))} mm, reaches D/6 = outside_diameter_mm / 6 = ${Number((d / 6).toPrecision(4))} mm, which is outside this thin-wall screen. Check outside_diameter_mm, design_pressure_mpa and corrosion_allowance_mm; a real wall this thick needs a thick-wall design under the code, which this tool does not give`);
}

function b311(args, c) {
  const p = args.design_pressure_mpa;
  const d = args.outside_diameter_mm;
  const sew = c.allowable_stress_mpa * c.joint_efficiency * c.weld_strength_factor;
  if (exceeds(p / (c.allowable_stress_mpa * c.joint_efficiency), SPECIAL_CONSIDERATION_RATIO)) {
    throw new RefusedInput('B31.1: P/(SE) above 0.385 requires special consideration outside this screen. Check design_pressure_mpa and b31_1.allowable_stress_mpa; a design at this ratio needs a thick-wall method');
  }
  const t = (p * d) / (2 * (sew + p * c.y));
  const minimum = t + args.corrosion_allowance_mm;
  const nominal = minimum / (1 - args.mill_undertolerance_fraction);
  checkWall('B31.1', nominal, d);
  return {
    code: 'ASME B31.1', t, minimum, nominal, mill: true, basis: sew,
    basisText: 'S E W: tabulated allowable stress at design temperature',
    factors: { allowable_stress_mpa: c.allowable_stress_mpa, joint_efficiency: c.joint_efficiency,
      weld_strength_factor: c.weld_strength_factor, y: c.y },
  };
}

function b313(args, c) {
  // pressure_thickness: t = PD/[2(SEW+PY)], tm = t + c, ordered = tm/(1 - mill).
  const p = args.design_pressure_mpa;
  const d = args.outside_diameter_mm;
  if (exceeds(p / (c.allowable_stress_mpa * c.quality_factor), SPECIAL_CONSIDERATION_RATIO)) {
    throw new RefusedInput('B31.3: P/(SE) above 0.385 requires special consideration (304.1.2(b)) outside this screen. Check design_pressure_mpa and b31_3.allowable_stress_mpa; a design at this ratio needs a thick-wall method');
  }
  const t = (p * d) / (2 * (c.allowable_stress_mpa * c.quality_factor * c.weld_strength_factor + p * c.y));
  const minimum = t + args.corrosion_allowance_mm;
  const nominal = minimum / (1 - args.mill_undertolerance_fraction);
  checkWall('B31.3', nominal, d);
  return {
    code: 'ASME B31.3', t, minimum, nominal, mill: true,
    basis: c.allowable_stress_mpa * c.quality_factor * c.weld_strength_factor,
    basisText: 'S E W: tabulated allowable stress at design temperature',
    factors: { allowable_stress_mpa: c.allowable_stress_mpa, quality_factor: c.quality_factor,
      weld_strength_factor: c.weld_strength_factor, y: c.y },
  };
}

function b314(args, c) {
  const s = c.design_factor * c.joint_factor * args.smys_mpa;
  const d = args.outside_diameter_mm;
  const t = (args.design_pressure_mpa * d) / (2 * s);
  const nominal = t + args.corrosion_allowance_mm;
  checkWall('B31.4', nominal, d);
  return {
    code: 'ASME B31.4', t, minimum: nominal, nominal, mill: false, basis: s,
    basisText: 'F E SMYS: design factor times joint factor times SMYS',
    factors: { smys_mpa: args.smys_mpa, design_factor: c.design_factor, joint_factor: c.joint_factor },
  };
}

function b318(args, c) {
  const s = args.smys_mpa * c.design_factor * c.joint_factor * c.temperature_derating_factor;
  const d = args.outside_diameter_mm;
  const t = (args.design_pressure_mpa * d) / (2 * s);
  const nominal = t + args.corrosion_allowance_mm;
  checkWall('B31.8', nominal, d);
  return {
    code: 'ASME B31.8', t, minimum: nominal, nominal, mill: false, basis: s,
    basisText: 'SMYS F E T: SMYS times design, joint and temperature derating factors',
    factors: { smys_mpa: args.smys_mpa, design_factor: c.design_factor, joint_factor: c.joint_factor,
      temperature_derating_factor: c.temperature_derating_factor },
  };
}

const ALLOWABLE_STRESS_RANGE = {
  unit: 'MPa', low: 40, high: 300,
  basis: 'carbon steel piping is allowed about 100 to 200 MPa, less at creep temperatures',
  hint: 'A stress in ksi must be multiplied by 6.895.',
};
// From NPS 14 the outside diameter in inches is the whole even number of the size. In mm the pipe sizes from
// NPS 1/2 to NPS 2 are 21.3, 26.7, 33.4, 42.2, 48.3 and 60.3, none of them whole.
const isLargeInchSize = od => od >= 22 && od <= 60 && od % 2 === 0;

const CLASS_150_MPA = 2;
const ORDINARY_PRESSURE_MPA = 4;
const wallAt = (args, pressure) => resultFor(compute, { ...args, design_pressure_mpa: pressure }, r => `${short(r.governing_nominal_thickness_mm)} mm`);

const unitChecks = [
  {
    field: 'outside_diameter_mm', unit: 'mm', low: 21, high: 2100,
    basis: 'ASME B36.10M pipe of NPS 1/2 is 21.3 mm and of NPS 80 is 2032 mm, while NPS 20 and smaller are numbers up to 20 in inches',
    hint: 'A diameter in inches must be multiplied by 25.4. For tube smaller than NPS 1/2 the result stands.',
    rule: 'A diameter in inches must be multiplied by 25.4.',
  },
  {
    field: 'design_pressure_mpa', unit: 'MPa', low: 0.1, high: 100,
    basis: '0.1 MPa is 1 bar',
    hint: 'A pressure in bar must be divided by 10 and in psi by 145.',
  },
  {
    field: 'corrosion_allowance_mm', unit: 'mm', low: 0.5, high: 15,
    basis: 'allowances are ordinarily 1 to 6 mm',
    hint: 'An allowance in inches must be multiplied by 25.4 and in m by 1000.',
  },
  {
    ordinary: 'outside_diameter_mm not a whole even number from 22 to 60, which is a pipe size in inches',
    relation: ({ outside_diameter_mm: od }) => (isLargeInchSize(od)
      ? `Check the unit of outside_diameter_mm. It is read in mm, and the value, ${readAs(od, 'mm')}, is the diameter of NPS ${od} pipe in inches. `
        + 'The ordinary range of pipe sizes in mm has no whole number here: NPS 1/2 to NPS 2 are 21.3, 26.7, 33.4, 42.2, 48.3 and 60.3 mm. '
        + 'A diameter in inches must be multiplied by 25.4. For a metric tube of this size the result stands.'
      : null),
    rule: 'Check the unit of outside_diameter_mm: it is read in mm, and the number is also a pipe size in inches. A diameter in inches must be multiplied by 25.4.',
  },
  {
    // ASME B16.5 carbon steel is rated 2.0 MPa in Class 150 and 5.1 MPa in Class 300, and cross-country lines run at about 4 to 15 MPa.
    // A design pressure between Class 150 and 4 MPa is uncommon, while 2 to 4 ksi is 14 to 28 MPa. It can be real, so the warning asks.
    ordinary: `design_pressure_mpa up to ${CLASS_150_MPA} MPa or from ${ORDINARY_PRESSURE_MPA} MPa`,
    relation: args => {
      const p = args.design_pressure_mpa;
      if (p === undefined || atMost(p, CLASS_150_MPA) || atLeast(p, ORDINARY_PRESSURE_MPA)) return null;
      return `Check the unit of design_pressure_mpa. It is read in MPa, and the value, ${readAs(p, 'MPa')}, is between the ordinary ranges of low-pressure piping (up to `
        + `${CLASS_150_MPA} MPa, Class 150) and of pipelines (from ${ORDINARY_PRESSURE_MPA} MPa). Is it in ksi? Then enter ${short(p * MPA_PER_KSI)}: the governing wall is `
        + `${wallAt(args, p * MPA_PER_KSI)} instead of ${wallAt(args, p)}. If it is in MPa, the result stands.`;
    },
  },
  {
    note: args => {
      const p = args.design_pressure_mpa;
      return atMost(p, CLASS_150_MPA) ? `design_pressure_mpa is ${readAs(p, 'MPa')}. If ${short(p)} ksi was meant, enter ${short(p * MPA_PER_KSI)}: the governing wall is then `
        + `${wallAt(args, p * MPA_PER_KSI)} instead of ${wallAt(args, p)}. Both readings are ordinary, so no warning is given.` : null;
    },
  },
  { field: 'b31_1.allowable_stress_mpa', value: args => args.b31_1?.allowable_stress_mpa, ...ALLOWABLE_STRESS_RANGE },
  { field: 'b31_3.allowable_stress_mpa', value: args => args.b31_3?.allowable_stress_mpa, ...ALLOWABLE_STRESS_RANGE },
];

function compute(args) {
  const steps = [[args.b31_1, b311], [args.b31_3, b313], [args.b31_4, b314], [args.b31_8, b318]];
  const rows = steps.filter(([block]) => block).map(([block, fn]) => fn(args, block));
  if (rows.length === 0) throw new RefusedInput('supply at least one of b31_1, b31_3, b31_4 and b31_8');
  for (const r of rows) {
    if (![r.t, r.minimum, r.nominal, r.basis].every(Number.isFinite) || r.t <= 0) {
      throw new RefusedInput('Wall thickness falls outside the numeric range of this screen');
    }
  }
  // First largest nominal wall in code order, as Python max().
  const governing = rows.reduce((a, b) => (b.nominal > a.nominal ? b : a));
  const codes = rows.map(r => ({
    code: r.code,
    pressure_design_thickness_mm: r.t,
    minimum_thickness_mm: r.minimum,
    nominal_thickness_mm: r.nominal,
    mill_undertolerance_applied: r.mill,
    stress_basis_mpa: r.basis,
    stress_basis: r.basisText,
    factors: r.factors,
  }));
  const warnings = [];
  if (args.b31_1 || args.b31_3) {
    warnings.push('The B31.1 and B31.3 allowable stresses are inputs. Check them against the code stress table '
      + 'for the material, design temperature and edition in use.');
  }
  if (args.b31_4 || args.b31_8) {
    warnings.push('B31.4 and B31.8 nominal walls do not include mill undertolerance. '
      + 'Confirm the ordered wall against the pipe specification.');
  }
  return {
    result: {
      governing_code: governing.code,
      governing_nominal_thickness_mm: governing.nominal,
      thinnest_nominal_thickness_mm: Math.min(...rows.map(r => r.nominal)),
      codes,
      why_they_differ: DIFFERENCES,
    },
    method: 'B31.1: tm = PD/(2(SEW + Py)) + A, ordered wall tm/(1 - mill). '
      + 'B31.3: t = PD/(2(SEW + PY)), tm = t + c, ordered wall tm/(1 - mill). '
      + 'B31.4: t = PD/(2 F E SMYS), tn = t + A. B31.8: t = PD/(2 SMYS F E T), tn = t + A. '
      + 'The governing code has the largest nominal wall.',
    references: [
      'ASME B31.1 straight pipe minimum wall equation (edition not checked), as implemented by digitalmodel',
      'ASME B31.3 304.1.2 equation (3a), as implemented by digitalmodel pressure_thickness',
      'ASME B31.4 steel pipe pressure design equation (edition not checked), as implemented by digitalmodel',
      'ASME B31.8 steel pipe design formula (edition not checked), as implemented by digitalmodel',
    ],
    citations: [
      { code_id: 'asme-b31-1', publisher: 'ASME', revision: null, section: 'straight pipe under internal pressure',
        note: 'No edition was checked.' },
      { code_id: 'asme-b31-3', publisher: 'ASME', revision: null, section: '304.1.1 and 304.1.2(a), equation (3a)',
        note: 'The edition is not claimed by this tool.' },
      { code_id: 'asme-b31-4', publisher: 'ASME', revision: null, section: 'pressure design of steel pipe',
        note: 'No edition was checked.' },
      { code_id: 'asme-b31-8', publisher: 'ASME', revision: null, section: 'steel pipe design formula',
        note: 'No edition was checked.' },
    ],
    assumptions: [
      'Straight pipe under positive internal gauge pressure. Every code uses the same pressure, diameter and allowance.',
      'The caller supplies each allowable stress and factor from the code in use. No material, location-class '
        + 'or temperature tables are built in.',
      'Nominal wall is the minimum wall to order. Select the next standard wall at or above it.',
    ],
    validity_range: [
      'Thin wall only: the ordered wall must be below D/6, and P/(SE) at most 0.385 for B31.1 and B31.3.',
      'Excludes external pressure, bends, branches, sustained and occasional loads, fatigue and hydrotest.',
      'Tool limits are 0 < P <= 100 MPa, 10 to 2500 mm outside diameter, 0 to 25 mm allowance and '
        + '0 to 0.3 mill undertolerance. B31.4 F <= 0.72 and B31.8 F <= 0.80.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'pipe_wall_thickness',
  title: 'Pipe wall thickness under ASME B31.1, B31.3, B31.4 and B31.8',
  description:
    'Compare the required wall thickness in mm of one straight pipe under internal pressure across ASME B31.1, B31.3, '
    + 'B31.4 and B31.8. For each code supplied, returns the pressure design thickness, the nominal wall to order and '
    + 'the allowable stress or design factor basis used, with the reasons the codes differ. '
    + 'Supply pressure, strengths and allowable stresses in MPa, diameter and corrosion allowance in mm, the mill '
    + 'undertolerance as a fraction, and the factors of each code. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: [
    'digitalmodel.process_piping.b31_wall_thickness.compare_b31_wall_thickness',
    'digitalmodel.process_piping.pressure.pressure_thickness',
  ],
  source: 'mcp-server/tools/pipe-wall-thickness.js',
  links: {},
  // Issue #374: no record shows the cited clause checked against an edition.
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  example: {
    design_pressure_mpa: 10, outside_diameter_mm: 323.9, corrosion_allowance_mm: 3, mill_undertolerance_fraction: 0.125,
    smys_mpa: 241, smts_mpa: 414,
    b31_1: { allowable_stress_mpa: 118, joint_efficiency: 1, weld_strength_factor: 1, y: 0.4 },
    b31_3: { allowable_stress_mpa: 138, quality_factor: 1, weld_strength_factor: 1, y: 0.4 },
    b31_4: { design_factor: 0.72, joint_factor: 1 },
    b31_8: { design_factor: 0.72, joint_factor: 1, temperature_derating_factor: 1 },
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    instructions: {
      text: 'pipe wall thickness compared across ASME B31.1, B31.3, B31.4 and B31.8',
    },
    label: {
      text: 'B31 wall thickness',
      intro: 'compare the required pipe wall thickness across four ASME B31 codes',
    },
    page: {
      summary:
        'Required wall thickness in mm for one straight pipe under internal pressure, compared across '
        + 'ASME B31.1, B31.3, B31.4 and B31.8. For each code the result gives the pressure design '
        + 'thickness, the nominal wall to order and the allowable stress or design factor basis used, '
        + 'with the reasons the codes differ. Supply the allowable stresses and factors from the code in '
        + 'use. No edition of B31.1, B31.4 or B31.8 has been checked.',
      basis:
        'ASME B31.1, B31.3 304.1.2, B31.4 and B31.8 pressure design equations as implemented by '
        + 'digitalmodel',
      example:
        'Compare the required wall thickness of an NPS 12 seamless Grade B carbon steel pipe (outside '
        + 'diameter 323.9 mm, SMYS 241 MPa, SMTS 414 MPa) at 10 MPa and 100 &deg;C with a 3 mm corrosion '
        + 'allowance and 12.5% mill undertolerance under ASME B31.1, B31.3, B31.4 and B31.8. Use '
        + 'allowable stresses of 118 MPa for B31.1 and 138 MPa for B31.3 with y = 0.4, design factor '
        + '0.72 for B31.4 and B31.8, and all joint, weld and temperature factors equal to 1. Which code '
        + 'governs and why do the results differ?',
    },
  },
};
