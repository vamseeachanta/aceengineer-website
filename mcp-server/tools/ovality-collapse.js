'use strict';

// Port of digitalmodel.subsea.pipeline.pipeline_pressure_dnv.dnv_collapse_pressure
// (re-exported by digitalmodel.subsea.pipeline.pipeline_pressure).
// f_y = SMYS alpha_U with alpha_U = 0.96 (DNV-OS-F101 October 2013 Eq. 5.4; value assumed), as digitalmodel #5792.
const { RefusedInput } = require('./common');
const { PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, STEEL_MODULUS_MPA } = require('../unit-check');

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outside_diameter_m', 'wall_thickness_m', 'smys_mpa', 'youngs_modulus_mpa', 'poisson_ratio', 'ovality_fraction'],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.01, maximum: 5, description: '[m]' },
    wall_thickness_m: { type: 'number', minimum: 0.001, maximum: 0.25, description: 't < D/2 [m]' },
    smys_mpa: { type: 'number', minimum: 1, maximum: 2000, description: '[MPa]' },
    youngs_modulus_mpa: { type: 'number', minimum: 100000, maximum: 300000, description: '[MPa]' },
    poisson_ratio: { type: 'number', minimum: 0, exclusiveMaximum: 0.5, description: '[dimensionless]' },
    ovality_fraction: {
      type: 'number', minimum: 0, maximum: 0.05,
      description: '(Dmax−Dmin)/D [dimensionless]',
    },
  },
};

function crossCheck(args) {
  if (args.outside_diameter_m <= 2 * args.wall_thickness_m) {
    return 'outside_diameter_m must exceed twice wall_thickness_m';
  }
  return null;
}

// First positive root of (p - p_el)(p^2 - p_p^2) = p p_el p_p f0 (D/t), by bisection on
// (0, min(p_el, p_p)) exactly as the Python: at most 64 halvings, stopping on stagnation.
function collapseRoot(pEl, pP, coeff) {
  const g = pc => (pc - pEl) * (pc ** 2 - pP ** 2) - pc * coeff;
  let lo = 0;
  let hi = Math.min(pEl, pP);
  for (let i = 0; i < 64; i += 1) {
    const mid = (lo + hi) / 2;
    if (mid === lo || mid === hi) return mid;
    if (g(mid) > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

const ALPHA_U = 0.96;

const unitChecks = [PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, STEEL_MODULUS_MPA];

function compute(args) {
  const {
    outside_diameter_m: d, wall_thickness_m: t, smys_mpa: smys, youngs_modulus_mpa: E, poisson_ratio: nu, ovality_fraction: f0,
  } = args;
  if (!(d > 0 && t > 0 && t < d / 2)) throw new RefusedInput('outside_diameter_m must exceed twice wall_thickness_m');
  const pEl = 2 * E * (t / d) ** 3 / (1 - nu ** 2);
  const pP = smys * ALPHA_U * 2 * t / d;
  const coeff = pEl * pP * f0 * (d / t);
  const pc = f0 === 0 || coeff === 0 ? Math.min(pEl, pP) : collapseRoot(pEl, pP, coeff);
  const result = {
    collapse_pressure_mpa: pc,
    elastic_collapse_pressure_mpa: pEl,
    plastic_collapse_pressure_mpa: pP,
    d_over_t: d / t,
  };
  if (!Object.values(result).every(Number.isFinite) || pc <= 0) {
    throw new RefusedInput('D/t or collapse pressure falls outside the numeric range of this screen');
  }
  return {
    result,
    method: 'Solve (p_c - p_el)(p_c^2 - p_p^2) = p_c p_el p_p f0 (D/t) for the first positive root p_c below '
      + 'min(p_el, p_p) by bisection, with p_el = 2 E (t/D)^3 / (1 - ν^2) and p_p = 2 f_y t / D and f_y = 0.96 SMYS. '
      + 'With zero ovality the root is min(p_el, p_p).',
    references: [
      'EPRG position paper Deeper, Longer and Thicker (2022), section 3.1, Equation (3), '
        + 'as implemented by digitalmodel dnv_collapse_pressure',
      'TU Delft, Local Buckling and Collapse of Thick Walled Pipe (2016), Equations (3.9) and (3.10) for p_el and p_p',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: '43322f48dc1eef9e043911f5050f77fa26cdad91',
      section: 'dnv_collapse_pressure',
      note: 'Equation numbering follows the public sources cited by digitalmodel. f_y = (SMYS - f_y,temp) alpha_U with '
        + 'alpha_U = 0.96 follows DNV-OS-F101 (October 2013) Eq. 5.4 as cited by digitalmodel; the value and clause are assumed, '
        + 'not checked against the licensed text. No DNV-ST-F101 edition was checked.',
    }],
    assumptions: [
      'Characteristic collapse pressure with the supplied initial ovality and nominal wall. '
        + 'Only the material strength factor alpha_U enters (through f_y); no fabrication, material resistance or safety class factor is applied.',
      'The plastic component uses f_y = 0.96 SMYS (alpha_U 0.96, alpha_fab 1.0). For elevated temperature, '
        + 'enter SMYS minus the temperature de-rating f_y,temp.',
    ],
    validity_range: [
      'Steel pipe with D > 2t under external pressure alone. The result is not an allowable pressure '
        + 'and excludes bending, tension and propagation buckling.',
      'Tool limits are 0.01 to 5 m outside diameter, 0.001 to 0.25 m wall, 1 to 2000 MPa SMYS, '
        + '100000 to 300000 MPa for E, 0 <= ν < 0.5 and 0 to 0.05 ovality.',
    ],
    warnings: ['Unfactored result. Apply the design factors of the governing code before comparing with external pressure.'],
  };
}

module.exports = {
  name: 'ovality_collapse',
  title: 'Collapse pressure with ovality (cubic interaction root)',
  description: 'Unfactored collapse pressure in MPa with initial ovality. EPRG 2022 Eq (3), first positive root.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.subsea.pipeline.pipeline_pressure_dnv.dnv_collapse_pressure'],
  source: 'mcp-server/tools/ovality-collapse.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The first golden case worked by hand in its review basis (the digitalmodel collapse root test) and again in this batch: '
        + 'p_el = 2 x 144000 x 0.05^3 = 36.000 MPa, p_p = 0.96 x 350 x 2 x 0.05 = 33.600 MPa, f0 D/t = 0.005 x 20 = 0.1; the cubic '
        + 'p^3 - 36 p^2 - (33.6^2 + 36 x 33.6 x 0.1) p + 36 x 33.6^2 = 0 has the root 27.337 MPa, the tool value. Parity with digitalmodel '
        + 'subsea.pipeline.pipeline_pressure_dnv.dnv_collapse_pressure (43322f48): 5 cases. No published worked example is pinned, and no DNV-ST-F101 edition was checked.',
    },
    known_limits: [
      'Characteristic (unfactored) collapse pressure: no safety class, material resistance or fabrication factor beyond alpha_U 0.96, so it is not an allowable pressure.',
      'External pressure alone: bending, tension and propagation buckling are not included; combined loading lowers the collapse pressure.',
      'Nominal wall and the given initial ovality; a thinner real wall or larger ovality gives a lower collapse pressure than this.',
      'f_y is 0.96 SMYS at ambient temperature; temperature de-rating is the user\'s, entered as a lower SMYS.',
      'Tool limits: E 100000 to 300000 MPa and ovality 0 to 0.05; values outside are refused.',
    ],
  },
  example: {
    outside_diameter_m: 0.3239, wall_thickness_m: 0.0159, smys_mpa: 450, youngs_modulus_mpa: 207000,
    poisson_ratio: 0.3, ovality_fraction: 0.005,
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: {
      text: 'ovality collapse',
      intro: 'estimate collapse pressure with initial ovality',
    },
    page: {
      summary:
        'Unfactored characteristic collapse pressure in MPa for steel pipe with initial ovality '
        + 'f<sub>0</sub>. The tool solves the cubic interaction equation for its first positive root and '
        + 'reports the elastic and plastic collapse components and D/t. No design factors are applied.',
      basis: 'EPRG 2022 Equation (3) as implemented by digitalmodel',
      example:
        'What is the unfactored collapse pressure in MPa of a steel pipe with a 0.3239 m outside '
        + 'diameter and a 0.0159 m wall, with SMYS 450 MPa, Young\'s modulus 207000 MPa, Poisson\'s ratio '
        + '0.3 and an initial ovality of 0.005?',
    },
  },
};
