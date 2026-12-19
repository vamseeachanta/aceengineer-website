'use strict';

// Port of digitalmodel.subsea.pipeline.api_rp_1111_installation.slay_bending_check and
// slay_allowable_bending_strain. The strains are geometry. The verdict is API RP 1111 (2009)
// Section 4.3.2.2 and is made only when all of its inputs are given: there is no fixed strain limit.
const { RefusedInput, EDITION_NOT_ESTABLISHED, followsEdition } = require('./common');
const { atMost, below, exceeds } = require('../limits');
const { PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA } = require('../unit-check');

const E = 207000;
const NU = 0.3;
const RHO_G = 1025 * 9.81;
const COLLAPSE_FACTORS = { seamless: 0.7, erw: 0.7, dsaw: 0.6 };
const MAX_D_OVER_T = 50;

const CHECK_INPUTS = {
  wall_thickness_m: { type: 'number', minimum: 0.001, maximum: 0.25, description: 'For the check: wall thickness t [m]. D/t must not exceed 50' },
  smys_mpa: { type: 'number', minimum: 1, maximum: 2000, description: 'For the check: specified minimum yield strength [MPa]' },
  sagbend_water_depth_m: { type: 'number', minimum: 0, maximum: 4000, description: 'For the check: largest water depth of the sagbend [m], normally the depth at touchdown' },
  overbend_water_depth_m: { type: 'number', minimum: 0, maximum: 4000, description: 'For the check: largest water depth of the overbend [m]. 0 when the stinger is above water' },
  ovality_percent: { type: 'number', minimum: 0, maximum: 10, description: 'For the check: ovality (Dmax - Dmin) / (Dmax + Dmin) [percent]. 0.5 means 0.005' },
  manufacturing: { enum: Object.keys(COLLAPSE_FACTORS), description: 'For the check: pipe manufacture that sets the collapse factor: seamless 0.7, erw 0.7, dsaw (cold expanded) 0.6' },
  strain_amplification_factor: {
    type: 'number', minimum: 1, maximum: 10,
    description: 'For the check: strain amplification factor for field joints, coating stiffness and wall or strength mismatch. 1 means none',
  },
  bending_safety_factor: {
    type: 'number', minimum: 1, maximum: 10,
    description: 'For the check: safety factor f1 on installation bending strain, chosen by the designer. API RP 1111 (2009) suggests 2.0 and uses 3.33 in its example. No default',
  },
};
const CHECK_FIELDS = Object.keys(CHECK_INPUTS);

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outside_diameter_m', 'sagbend_radius_m', 'overbend_radius_m'],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.01, maximum: 5, description: 'Steel pipe outside diameter D [m]' },
    sagbend_radius_m: {
      type: 'number', minimum: 0.1, maximum: 100000,
      description: 'Minimum radius of curvature in the sagbend R_sag [m], at least 10 D',
    },
    overbend_radius_m: {
      type: 'number', minimum: 0.1, maximum: 100000,
      description: 'Radius of curvature over the stinger in the overbend R_over [m], at least 10 D',
    },
    ...CHECK_INPUTS,
  },
};

const isChecked = args => CHECK_FIELDS.some(k => k in args);

function crossCheck(args) {
  const tenD = 10 * args.outside_diameter_m;
  if (below(args.sagbend_radius_m, tenD) || below(args.overbend_radius_m, tenD)) {
    return 'each radius must be at least 10 times outside_diameter_m (bending strain at most 5 %)';
  }
  if (!isChecked(args)) return null;
  const missing = CHECK_FIELDS.filter(k => !(k in args));
  if (missing.length) return `the buckling check also needs ${missing.join(', ')}; it has no defaults`;
  if (args.outside_diameter_m <= 2 * args.wall_thickness_m) return 'outside_diameter_m must exceed twice wall_thickness_m';
  if (exceeds(args.outside_diameter_m / args.wall_thickness_m, MAX_D_OVER_T)) {
    return 'outside_diameter_m / wall_thickness_m must not exceed 50, the limit of Equation (13)';
  }
  return null;
}

const RADIUS_RANGE = {
  unit: 'm', low: 10, high: 5000,
  basis: 'stinger radii are tens to a few hundred metres, and beyond 5,000 m even a 1.5 m pipe strains only 0.015 %',
  hint: 'A radius in mm must be divided by 1000.',
};
const unitChecks = [
  PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA,
  { field: 'sagbend_radius_m', ...RADIUS_RANGE },
  { field: 'overbend_radius_m', ...RADIUS_RANGE },
  {
    field: 'sagbend_water_depth_m', unit: 'm', low: 5, high: 4000,
    basis: 'S-lay vessels need several metres of water and pipelines have been laid to about 3,000 m',
    hint: 'A depth in km must be multiplied by 1000.',
  },
  {
    field: 'ovality_percent', unit: 'percent', low: 0.05, high: 3,
    basis: 'line pipe is delivered with about 0.1 to 1.5 % out-of-roundness',
    hint: 'An ovality given as a fraction must be multiplied by 100: 0.005 is 0.5 percent.',
  },
];

function buckling(args, region, strain) {
  const { outside_diameter_m: d, wall_thickness_m: t, smys_mpa: smys, bending_safety_factor: f1 } = args;
  const yieldPressure = 2 * smys * (t / d);
  const elasticPressure = 2 * E * (t / d) ** 3 / (1 - NU ** 2);
  const collapse = yieldPressure * elasticPressure / Math.sqrt(yieldPressure ** 2 + elasticPressure ** 2);
  const reduction = 1 / (1 + 20 * (args.ovality_percent / 100));
  const bucklingStrain = t / (2 * d);
  const pressure = RHO_G * args[`${region}_water_depth_m`] / 1e6;
  const pressureRatio = pressure / (COLLAPSE_FACTORS[args.manufacturing] * collapse);
  return {
    pressure,
    allowable: Math.max(0, bucklingStrain * (reduction - pressureRatio) / f1),
    utilisation: (f1 * args.strain_amplification_factor * strain / bucklingStrain + pressureRatio) / reduction,
  };
}

const NO_CHECK_WARNING = 'No verdict: the strains are geometry only. The allowable strain depends on D/t, external pressure, '
  + 'ovality and the safety factor. To check it, give all of these inputs: '
  + `${CHECK_FIELDS.join(', ')}.`;

function compute(args) {
  const d = args.outside_diameter_m;
  const sag = d / (2 * args.sagbend_radius_m);
  const over = d / (2 * args.overbend_radius_m);
  const result = { sagbend_strain: sag, overbend_strain: over };
  const checked = isChecked(args);
  const warnings = [];
  if (checked) {
    const s = buckling(args, 'sagbend', sag);
    const o = buckling(args, 'overbend', over);
    Object.assign(result, {
      pass_fail: atMost(s.utilisation, 1) && atMost(o.utilisation, 1) ? 'PASS' : 'FAIL',
      sagbend_allowable_strain: s.allowable,
      overbend_allowable_strain: o.allowable,
      sagbend_utilisation: s.utilisation,
      overbend_utilisation: o.utilisation,
      governing_region: o.utilisation > s.utilisation ? 'overbend' : 'sagbend',
      sagbend_external_pressure_mpa: s.pressure,
      overbend_external_pressure_mpa: o.pressure,
    });
    if (s.allowable === 0 || o.allowable === 0) {
      warnings.push('The external pressure alone uses the whole limit in at least one region, so no bending strain is allowed there.');
    }
  } else {
    warnings.push(NO_CHECK_WARNING);
  }
  if (![sag, over].every(x => x > 0) || !Object.values(result).every(x => typeof x === 'string' || Number.isFinite(x))) {
    throw new RefusedInput('Bending strain falls outside the numeric range of this screen');
  }
  return {
    result,
    method: 'Nominal bending strain ε = D / (2 R) in the sagbend and the overbend.'
      + (checked ? ' Check: allowable strain = εb (g - Po / (fc Pc)) / f1, with εb = t / (2D), g = 1 / (1 + 20 δ) for ovality δ, '
        + 'Pc = Py Pe / sqrt(Py² + Pe²), Py = 2 SMYS (t/D) and Pe = 2 E (t/D)³ / (1 - ν²), E = 207000 MPa and ν = 0.3. '
        + 'fc is 0.7 for seamless and ERW pipe and 0.6 for DSAW pipe. Po = ρ g h. '
        + 'Utilisation = (f1 SAF ε / εb + Po / (fc Pc)) / g. PASS when both utilisations are at most 1, '
        + 'which is when SAF ε is at most the allowable strain.' : ''),
    references: checked ? [
      'API RP 1111 (2009) Section 4.3.2.2, Equations (13), (14) and (17) (bending with external pressure, safety factor, strain amplification)',
      'API RP 1111 (2009) Section 4.3.2.1, Equations (10) to (12) (collapse pressure)',
      'API RP 1111 errata, May 2011 (collapse factor of Equation (13))',
    ] : ['Geometry of a pipe bent to a radius, as implemented by digitalmodel slay_bending_check. No code clause is used.'],
    citations: checked ? [{
      code_id: 'api-rp-1111-4t', publisher: 'API', revision: '2009', section: '4.3.2.2, equations (13), (14) and (17)',
      note: 'Checked against the 2009 edition and its May 2011 errata. Later editions were not checked.',
    }] : [],
    assumptions: [
      'Radii are the minimum radii of curvature of the pipe centreline in each region, from a lay analysis or stinger geometry.',
      ...(checked ? [
        'The pipe is empty, so the full hydrostatic pressure acts across the wall. Seawater density is 1025 kg/m3 and g is 9.81 m/s2.',
        'The bending safety factor and the strain amplification factor are the values supplied by the user.',
        'The collapse factor is the value printed in the 2009 edition, as in pipe_bending_external_pressure. The May 2011 errata replaces '
          + 'it with fo / g, which gives an equal or higher allowable strain.',
      ] : []),
    ],
    validity_range: [
      'The strains are nominal, from curvature alone. They exclude strain concentration, axial tension and residual curvature.',
      'The check covers local buckling under bending with external pressure, for D/t up to 50. It does not cover axial tension, propagating '
        + 'buckling, fracture, fatigue, coating limits or the strain limit of the installation specification.',
      'Tool limits are 0.01 to 5 m outside diameter, radii from 10 D to 100000 m, 0.001 to 0.25 m wall thickness, 1 to 2000 MPa SMYS, '
        + '0 to 4000 m water depth, 0 to 10 percent ovality and 1 to 10 for both factors.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'slay_strain',
  title: 'S-lay overbend and sagbend bending strain',
  description:
    'Calculate S-lay installation bending strain in the overbend and sagbend from the pipe outside diameter and the '
    + 'radius of curvature in each region (ε = D / 2R). With the wall thickness, SMYS, water depths, ovality, manufacture, strain '
    + 'amplification factor and bending safety factor, also checks both strains against API RP 1111 (2009) Section 4.3.2.2 and returns the '
    + 'allowable strains, utilisations and PASS or FAIL. Without all of those inputs there is no allowable strain and no verdict: ask the user for them. '
    + 'Supply diameter, wall thickness, radii and water depths in m, SMYS in MPa and ovality in percent. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'pass_fail', pass: 'PASS' }],
  portedFrom: ['digitalmodel.subsea.pipeline.api_rp_1111_installation.slay_bending_check'],
  source: 'mcp-server/tools/slay-strain.js',
  links: {},
  // Issue #374 record: review_basis in tests/js/fixtures/mcp-golden/slay_strain.json.
  // Section 4.3.2.2 was read in the 2009 edition with its May 2011 errata. The strain alone uses no clause.
  editionBasis: args => (isChecked(args) ? followsEdition('API RP 1111', '2009') : EDITION_NOT_ESTABLISHED),
  example: {
    outside_diameter_m: 0.508, sagbend_radius_m: 200, overbend_radius_m: 150, wall_thickness_m: 0.0127, smys_mpa: 448.16,
    sagbend_water_depth_m: 300, overbend_water_depth_m: 0, ovality_percent: 0.5, manufacturing: 'seamless',
    strain_amplification_factor: 1, bending_safety_factor: 2,
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    instructions: {
      text: 'S-lay overbend and sagbend bending strain',
    },
    label: {
      text: 'S-lay strain',
      intro: 'check S-lay overbend and sagbend strain',
    },
    page: {
      summary:
        'Bending strain &epsilon; = D/(2R) in the S-lay overbend and sagbend from the outside diameter '
        + 'and the radius of curvature in each region. With wall thickness, SMYS, water depths, ovality, '
        + 'manufacture and the two factors chosen by the user, the result adds the allowable strain for '
        + 'bending with external pressure, each utilisation and PASS or FAIL. Without them there is no verdict.',
      basis: 'API RP 1111 (2009) Section 4.3.2.2 for the check; the strain is geometry',
      example:
        'A seamless pipe with a 0.508 m outside diameter, a 0.0127 m wall and SMYS of 448.16 MPa is laid by S-lay in '
        + '300 m of water. The sagbend radius is 200 m and the stinger radius is 150 m, with the overbend above water '
        + '(0 m depth). Ovality is 0.5 percent, the strain amplification factor is 1 and the bending safety factor is 2. '
        + 'Do the bending strains pass API RP 1111?',
    },
  },
};
