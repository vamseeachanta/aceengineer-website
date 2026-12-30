'use strict';

// Port of digitalmodel.subsea.pipeline.pipeline_pressure.api_collapse_pressure, and with
// manufacturing and water_depth_m, of api_external_collapse_check (issue #373).
const { SITE, RefusedInput, digitalmodelExample } = require('./common');
const { atMost } = require('../limits');
const { PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, STEEL_MODULUS_MPA, WATER_DEPTH, kilometreNote } = require('../unit-check');

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outside_diameter_m', 'wall_thickness_m', 'smys_mpa', 'youngs_modulus_mpa', 'poisson_ratio'],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.01, maximum: 5, description: '[m]' },
    wall_thickness_m: { type: 'number', minimum: 0.001, maximum: 0.25, description: 't < D/2 [m]' },
    smys_mpa: { type: 'number', minimum: 1, maximum: 2000, description: '[MPa]' },
    youngs_modulus_mpa: { type: 'number', minimum: 100000, maximum: 300000, description: '[MPa]' },
    poisson_ratio: { type: 'number', minimum: 0, exclusiveMaximum: 0.5, description: '[dimensionless]' },
    manufacturing: {
      enum: ['seamless', 'ERW', 'DSAW'],
      description: 'Seamless/ERW 0.7, DSAW 0.6',
    },
    water_depth_m: {
      type: 'number', minimum: 0, maximum: 4000,
      description: '[m]',
    },
  },
};

const CHECK_PAIR = ['manufacturing', 'water_depth_m'];
// Fixed in digitalmodel api_external_collapse_check (pipeline_pressure.py at ae8ad205):
// _MANUFACTURING_FACTORS, _E_STEEL, _NU_STEEL, _RHO_SW and _G. The check has no E or ν argument.
const COLLAPSE_FACTORS = { seamless: 0.7, ERW: 0.7, DSAW: 0.6 };
const ENGINE_E_MPA = 207000;
const ENGINE_NU = 0.3;
const SEAWATER_DENSITY = 1025;
const GRAVITY = 9.81;

function crossCheck(args) {
  if (args.outside_diameter_m <= 2 * args.wall_thickness_m) {
    return 'outside_diameter_m must exceed twice wall_thickness_m';
  }
  const given = CHECK_PAIR.filter(k => k in args);
  if (given.length === 1) {
    const missing = CHECK_PAIR.find(k => !(k in args));
    return `${missing} is required when ${given[0]} is given; the collapse check has no default`;
  }
  if (given.length === 2 && (args.youngs_modulus_mpa !== ENGINE_E_MPA || args.poisson_ratio !== ENGINE_NU)) {
    return 'the collapse check needs youngs_modulus_mpa 207000 and poisson_ratio 0.3, '
      + 'the fixed values of the digitalmodel check; omit manufacturing and water_depth_m for other values';
  }
  return null;
}

const unitChecks = [PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, STEEL_MODULUS_MPA, { field: 'water_depth_m', ...WATER_DEPTH },
  kilometreNote('water_depth_m', compute, ['pass_fail', 'PASS'])];

function pressures(d, t, smys, E = ENGINE_E_MPA, nu = ENGINE_NU) {
  const tOverD = t / d;
  const py = 2 * smys * tOverD;
  const pe = 2 * E * tOverD ** 3 / (1 - nu ** 2);
  const pc = (py * pe) / Math.sqrt(py ** 2 + pe ** 2);
  return {
    collapse_pressure_mpa: pc,
    yield_pressure_mpa: py,
    elastic_collapse_pressure_mpa: pe,
    d_over_t: d / t,
  };
}

function compute(args) {
  const result = pressures(args.outside_diameter_m, args.wall_thickness_m, args.smys_mpa, args.youngs_modulus_mpa, args.poisson_ratio);
  const pc = result.collapse_pressure_mpa;
  if (!Object.values(result).every(Number.isFinite) || pc <= 0) {
    throw new RefusedInput('D/t or collapse pressure falls outside the numeric range of this screen');
  }
  const checked = 'manufacturing' in args;
  if (checked) {
    // api_external_collapse_check with ovality 0: p_water <= f_o p_c.
    const factor = COLLAPSE_FACTORS[args.manufacturing];
    const water = args.water_depth_m > 0 ? SEAWATER_DENSITY * GRAVITY * args.water_depth_m / 1e6 : 0;
    const allowable = factor * pc;
    const utilisation = water / allowable;
    Object.assign(result, {
      manufacturing: args.manufacturing,
      collapse_factor: factor,
      collapse_factor_source: 'digitalmodel api_external_collapse_check: 0.7 for seamless or ERW, 0.6 for DSAW',
      water_depth_m: args.water_depth_m,
      water_pressure_mpa: water,
      allowable_pressure_mpa: allowable,
      utilisation,
      pass_fail: atMost(utilisation, 1) ? 'PASS' : 'FAIL',
    });
  }
  return {
    result,
    method: 'Combine yield pressure p_y = 2 SMYS (t/D) and elastic collapse pressure p_e = 2 E (t/D)^3 / (1 - ν^2) '
      + 'to obtain p_c = p_y p_e / sqrt(p_y^2 + p_e^2).',
    references: ['API RP 1111 Equation (10) as implemented by digitalmodel api_collapse_pressure'],
    citations: [{
      code_id: 'api-rp-1111', publisher: 'API', revision: '2009', section: '4.3.2.1, equations (9) to (12)',
      note: 'Equations and collapse factors checked against the 2009 edition. Later editions were not checked.',
    }, {
      code_id: 'api-rp-1111-4t', publisher: 'API', revision: '2009', section: '4.3.2.1, equation (10)',
      wiki_path: 'wikis/pipeline-engineering/wiki/standards/api-rp-1111-4t.md', source_sibling: 'generic',
    }, digitalmodelExample('pipe_collapse')],
    assumptions: [
      'The pipe is circular with uniform wall thickness. The calculation excludes ovality. '
        + (checked ? `collapse_pressure_mpa has no design factor. allowable_pressure_mpa is that pressure times the collapse factor ${COLLAPSE_FACTORS[args.manufacturing]}.`
          : 'No design factor is applied.'),
      'The calculation uses the supplied dimensions and material properties without deductions or derating.',
      checked
        ? 'The check is p_water <= f_o × p_c with no ovality, as digitalmodel api_external_collapse_check gives it '
          + '(API RP 1111, 2009, Section 4.3.2.1, Equation (9)). '
          + 'p_water = 1025 kg/m3 × 9.81 m/s2 × depth, and internal pressure is taken as zero.'
        : 'Give manufacturing and water_depth_m together to add the collapse check at that depth. There is no default.',
    ],
    validity_range: [
      `Steel pipe with D > 2t under external pressure alone. This screen does not assess combined loads${checked ? '' : ' or establish allowable pressure'}.`,
      'Tool limits are 0.01 to 5 m outside diameter, 0.001 to 0.25 m wall thickness, '
        + '1 to 2000 MPa SMYS, 100000 to 300000 MPa for E and 0 <= ν < 0.5. '
        + 'The optional check accepts 0 to 4000 m water depth and only E = 207000 MPa with ν = 0.3.',
    ],
    warnings: [],
  };
}

module.exports = {
  name: 'pipe_collapse',
  title: 'Pipe collapse pressure (API RP 1111)',
  description: 'Unfactored collapse pressure (MPa), API RP 1111 Equation (10). Excludes ovality. Ask for manufacture and depth together. No defaults.',
  inputSchema,
  crossCheck,
  compute,
  pressures,
  unitChecks,
  verdicts: [{ field: 'pass_fail', pass: 'PASS' }],
  portedFrom: [
    'digitalmodel.subsea.pipeline.pipeline_pressure.api_collapse_pressure',
    'digitalmodel.subsea.pipeline.pipeline_pressure.api_elastic_collapse_pressure',
    'digitalmodel.subsea.pipeline.pipeline_pressure.api_external_collapse_check',
  ],
  source: 'mcp-server/tools/pipe-collapse.js',
  links: { related_demo: `${SITE}/demos/wall-thickness.html` },
  // Issue #374 record: review_basis in the mcp-golden fixture pipe_collapse.json.
  // Section 4.3.2.1 was read in the 2009 edition.
  editionBasis: require('./common').followsEdition('API RP 1111', '2009'),
  example: { outside_diameter_m: 0.32385, wall_thickness_m: 0.0127, smys_mpa: 448.16, youngs_modulus_mpa: 207000, poisson_ratio: 0.3 },
  evidence: {
    checked_against: {
      check_kind: 'published example',
      comparator: 'API RP 1111 (2009) Annex D worked example, which Equations (9) to (12) reproduce (review basis of the golden '
        + 'case, issue #374), and a hand check of the first golden case: Py 35.150 MPa, Pe 27.437 MPa, Pc 21.628 MPa; '
        + 'seamless pipe at 1000 m gives utilisation 0.664.',
    },
    known_limits: [
      'Ovality is excluded: the collapse pressure of an oval pipe is lower than this result.',
      'External pressure alone: bending and tension combined with pressure are not assessed (see pipe_bending_external_pressure).',
      'The optional depth check accepts only E = 207000 MPa with nu = 0.3, seawater 1025 kg/m3 and zero internal pressure.',
    ],
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 11,
    label: {
      rank: 8,
      text: 'collapse',
    },
    page: {
      rank: 7,
      summary:
        'Unfactored external collapse pressure in MPa for circular steel pipe. The result includes the '
        + 'yield and elastic collapse pressures and the diameter-to-wall ratio D/t. The calculation '
        + 'excludes ovality. With the pipe manufacture and a water depth supplied by the user, it adds the '
        + 'allowable pressure, utilisation and PASS or FAIL.',
      basis: 'API RP 1111 Equation (10) as implemented by digitalmodel',
      example:
        'What is the unfactored collapse pressure in MPa for a circular steel pipe with an outside '
        + 'diameter of 0.32385 m and a wall thickness of 0.0127 m? Use an SMYS of 448.16 MPa, Young\'s '
        + 'modulus of 207000 MPa and Poisson\'s ratio of 0.3.',
    },
  },
};
