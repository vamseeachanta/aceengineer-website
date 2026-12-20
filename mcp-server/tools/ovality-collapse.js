'use strict';

// Port of digitalmodel.subsea.pipeline.pipeline_pressure_dnv.dnv_collapse_pressure
// (re-exported by digitalmodel.subsea.pipeline.pipeline_pressure).
const { RefusedInput } = require('./common');
const { PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, STEEL_MODULUS_MPA } = require('../unit-check');

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outside_diameter_m', 'wall_thickness_m', 'smys_mpa', 'youngs_modulus_mpa', 'poisson_ratio', 'ovality_fraction'],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.01, maximum: 5, description: 'Steel pipe outside diameter D [m]' },
    wall_thickness_m: { type: 'number', minimum: 0.001, maximum: 0.25, description: 'Wall thickness t [m], less than half D' },
    smys_mpa: { type: 'number', minimum: 1, maximum: 2000, description: 'Specified minimum yield strength fy [MPa]' },
    youngs_modulus_mpa: { type: 'number', minimum: 100000, maximum: 300000, description: "Young's modulus E [MPa]" },
    poisson_ratio: { type: 'number', minimum: 0, exclusiveMaximum: 0.5, description: "Poisson's ratio ν [dimensionless]" },
    ovality_fraction: {
      type: 'number', minimum: 0, maximum: 0.05,
      description: 'Initial ovality f0 = (Dmax - Dmin) / D [dimensionless], a fraction, not a percent: 0.005 for 0.5 %',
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

const unitChecks = [PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, STEEL_MODULUS_MPA];

function compute(args) {
  const {
    outside_diameter_m: d, wall_thickness_m: t, smys_mpa: smys, youngs_modulus_mpa: E, poisson_ratio: nu, ovality_fraction: f0,
  } = args;
  if (!(d > 0 && t > 0 && t < d / 2)) throw new RefusedInput('outside_diameter_m must exceed twice wall_thickness_m');
  const pEl = 2 * E * (t / d) ** 3 / (1 - nu ** 2);
  const pP = smys * 2 * t / d;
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
      + 'min(p_el, p_p) by bisection, with p_el = 2 E (t/D)^3 / (1 - ν^2) and p_p = 2 fy t / D. '
      + 'With zero ovality the root is min(p_el, p_p).',
    references: [
      'EPRG position paper Deeper, Longer and Thicker (2022), section 3.1, Equation (3), '
        + 'as implemented by digitalmodel dnv_collapse_pressure',
      'TU Delft, Local Buckling and Collapse of Thick Walled Pipe (2016), Equations (3.9) and (3.10) for p_el and p_p',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: '40e5cb92e0a36aec99c79ac2ce2d25459b66b7c6',
      section: 'dnv_collapse_pressure',
      note: 'Equation numbering follows the public sources cited by digitalmodel. No DNV-ST-F101 edition was checked.',
    }],
    assumptions: [
      'Characteristic collapse pressure with the supplied initial ovality and nominal wall. '
        + 'No fabrication factor, material strength factor or safety class factor is applied.',
      'The plastic component uses fy directly. Supply derated yield strength for elevated temperature.',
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
  description:
    'Screen the unfactored characteristic external collapse pressure in MPa of steel pipe with initial ovality. '
    + 'Solves the cubic collapse interaction equation (EPRG 2022 Equation (3)) for its first positive root and '
    + 'returns the elastic and plastic collapse components and D/t. No design factors are applied. '
    + 'Supply diameter and wall thickness in m, SMYS and elastic modulus in MPa, the Poisson ratio, and ovality as a '
    + 'fraction (0.005 for 0.5 %). Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.subsea.pipeline.pipeline_pressure_dnv.dnv_collapse_pressure'],
  source: 'mcp-server/tools/ovality-collapse.js',
  links: {},
  example: {
    outside_diameter_m: 0.3239, wall_thickness_m: 0.0159, smys_mpa: 450, youngs_modulus_mpa: 207000,
    poisson_ratio: 0.3, ovality_fraction: 0.005,
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    instructions: {
      text: 'unfactored collapse pressure with initial ovality',
    },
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
