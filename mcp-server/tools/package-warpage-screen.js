'use strict';

// Chip package warpage screen: stack curvature on a uniform temperature change, the circular-arc sagitta over the die
// and substrate diagonals, and the CTE-mismatch strain. Port of digitalmodel.thermal.package_thermal
// .package_warpage_screen (part of digitalmodel#8060), with the same order of arithmetic as stack_curvature: plane
// sections, zero net force and zero net moment per unit width, solved for the bottom-face strain and the curvature.
// The engine returns radius_m = inf for a flat stack; JSON has no infinity, so the tool returns null and the parity
// adapter maps inf to None.
const { RefusedInput } = require('./common');

const MM = 1e-3;

const SCREENING_NOTICE = 'Screening calculation only: a one-dimensional resistance network and thin-layer beam '
  + 'warpage from caller inputs. It is not a JEDEC JESD51 thermal test or a JESD22-B112 '
  + 'warpage measurement; package sign-off needs simulation or test.';

const REFERENCES = [
  'S. Timoshenko, Analysis of bi-metal thermostats, J. Opt. Soc. Am. 11(3), 1925, pp. 233-255 '
    + '(two-layer curvature; the n-layer solve reduces to it)',
  'warpage as the circular-arc sagitta over the diagonal',
];

const NOT_ESTABLISHED = [
  'JEDEC JESD22-B112 warpage limits by package size',
  'die smaller than substrate (local bending under the footprint)',
  'temperature-dependent CTE and modulus, viscoelastic mould compound',
];

const dims = description => ({ type: 'array', minItems: 2, maxItems: 2,
  items: { type: 'number', exclusiveMinimum: 0 }, description });
const perLayer = (items, description) => ({ type: 'array', minItems: 2, maxItems: 20, items, description });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['die_dims_mm', 'substrate_dims_mm', 'layer_cte_ppm_per_k', 'layer_moduli_gpa', 'layer_thicknesses_mm',
    'reflow_delta_t_c'],
  properties: {
    die_dims_mm: dims('[mm] length, width'),
    substrate_dims_mm: dims('[mm] length, width'),
    layer_cte_ppm_per_k: perLayer({ type: 'number' }, '[ppm/K] bottom to top'),
    layer_moduli_gpa: perLayer({ type: 'number', exclusiveMinimum: 0 }, '[GPa] E, or E/(1-nu) for a plate'),
    layer_thicknesses_mm: perLayer({ type: 'number', exclusiveMinimum: 0 }, '[mm]'),
    reflow_delta_t_c: { type: 'number', description: '[K] from stress-free; negative on cooling' },
    warpage_limit_um: { type: 'number', exclusiveMinimum: 0, description: '[um] optional caller limit' },
  },
};

function crossCheck(a) {
  const n = a.layer_cte_ppm_per_k.length;
  for (const key of ['layer_moduli_gpa', 'layer_thicknesses_mm']) {
    if (a[key].length !== n) return `${key}: must be a list of ${n} values, one per layer_cte_ppm_per_k entry`;
  }
  return null;
}

// digitalmodel stack_curvature: eps(z) = eps0 + kappa z from the bottom face.
function stackCurvature(cte, moduli, thicknesses, dt) {
  const alpha = cte.map(x => x * 1e-6);
  const e = moduli.map(x => x * 1e9);
  const t = thicknesses.map(x => x * MM);
  let a11 = 0; let a12 = 0; let a22 = 0; let b1 = 0; let b2 = 0;
  let z0 = 0;
  for (let i = 0; i < alpha.length; i += 1) {
    const z1 = z0 + t[i];
    const s1 = z1 - z0;
    const s2 = (z1 ** 2 - z0 ** 2) / 2;
    const s3 = (z1 ** 3 - z0 ** 3) / 3;
    a11 += e[i] * s1;
    a12 += e[i] * s2;
    a22 += e[i] * s3;
    b1 += e[i] * alpha[i] * dt * s1;
    b2 += e[i] * alpha[i] * dt * s2;
    z0 = z1;
  }
  const det = a11 * a22 - a12 * a12;
  const eps0 = (b1 * a22 - b2 * a12) / det;
  const kappa = (a11 * b2 - a12 * b1) / det;
  if (!Number.isFinite(kappa) || !Number.isFinite(eps0)) throw new RefusedInput('layer_moduli_gpa: the stack equations are singular or overflow');
  return { kappa, midPlane: eps0 + (kappa * z0) / 2, thicknessMm: z0 / MM };
}

function sagittaUm(kappa, spanM) {
  if (kappa === 0) return 0.0;
  const radius = 1.0 / Math.abs(kappa);
  const half = spanM / 2.0;
  if (half >= radius) throw new RefusedInput('layer_cte_ppm_per_k: the span exceeds the arc diameter; curvature too large for a sagitta');
  return (radius - Math.sqrt(radius * radius - half * half)) * 1e6;
}

function compute(a) {
  const dt = a.reflow_delta_t_c;
  const k = stackCurvature(a.layer_cte_ppm_per_k, a.layer_moduli_gpa, a.layer_thicknesses_mm, dt);
  const kappa = k.kappa;
  const warpage = {};
  for (const [key, [l, w]] of [['die', a.die_dims_mm], ['substrate', a.substrate_dims_mm]]) {
    const diag = Math.hypot(l, w);
    warpage[key] = { diagonal_mm: diag, warpage_um: sagittaUm(kappa, diag * MM) };
  }
  const mismatch = (Math.max(...a.layer_cte_ppm_per_k) - Math.min(...a.layer_cte_ppm_per_k)) * 1e-6 * Math.abs(dt);
  const warnings = [
    'every layer is taken to cover the substrate: a die smaller than its substrate bends the substrate only under '
      + 'its footprint, and that case is not established',
  ];
  let limit;
  if (a.warpage_limit_um === undefined) {
    limit = { status: 'not established',
      gap: 'JEDEC JESD22-B112 limit by package size is not built in; pass warpage_limit_um' };
    warnings.push('no warpage limit given: JEDEC JESD22-B112 limits by package size are not built in');
  } else {
    const lim = a.warpage_limit_um;
    const governing = warpage.substrate.warpage_um;
    limit = { status: governing <= lim ? 'within limit' : 'exceeds limit', limit_um: lim,
      governing_warpage_um: governing, basis: 'caller limit against the substrate-diagonal warpage' };
    if (governing > lim) warnings.push(`substrate-diagonal warpage ${governing.toFixed(3)} um exceeds the limit ${lim.toFixed(3)} um`);
  }

  return {
    result: {
      curvature_1_m: kappa,
      radius_m: kappa === 0 ? null : 1.0 / Math.abs(kappa),
      convex_side: kappa === 0 ? 'flat' : (kappa > 0 ? 'top layer' : 'bottom layer'),
      mid_plane_strain: k.midPlane,
      total_thickness_mm: k.thicknessMm,
      warpage,
      cte_mismatch_strain: mismatch,
      limit,
      not_established: [...NOT_ESTABLISHED],
    },
    method: 'Layers listed bottom to top are bonded thin beams with free thermal strain alpha_i dT. Plane sections, zero '
      + 'net force and zero net moment per unit width give two linear equations for the bottom-face strain and the '
      + 'curvature; for two layers this is the bi-metal curvature of Timoshenko (1925). The moduli are used as given (E '
      + 'for a beam, E / (1 - nu) for a biaxially bent plate). Warpage over each diagonal is the circular-arc sagitta '
      + 'R - sqrt(R^2 - (L/2)^2). Positive curvature puts the top layer on the convex side. The CTE-mismatch strain is '
      + '(max CTE - min CTE) |dT|. ' + SCREENING_NOTICE,
    references: [...REFERENCES],
    citations: [{
      code_id: 'S. Timoshenko, Analysis of bi-metal thermostats', revision: 'J. Opt. Soc. Am. 11(3), 1925',
      section: 'pp. 233-255 (bi-metal curvature 1/rho)',
      note: 'Method locator as ported by digitalmodel thermal.package_thermal (#8060); JEDEC JESD22-B112 limits are not '
        + 'established.',
    }],
    assumptions: [
      'Thin-layer beam theory with free ends; perfectly bonded layers; constant CTE and modulus over dT.',
      'Every layer covers the whole span; the curvature is uniform, so warpage is the arc sagitta over each diagonal.',
    ],
    validity_range: [
      'Screening of package bow from a uniform temperature change; not a JESD22-B112 shadow-moire measurement or a '
        + 'finite-element model.',
      '2 to 20 layers.',
    ],
    warnings,
  };
}

// Synthetic equal-layer stack of the digitalmodel #8060 engine test: kappa = 1.5 x 14e-6 x 100 / 0.001 = 2.1 1/m.
const EXAMPLE = {
  die_dims_mm: [10, 10],
  substrate_dims_mm: [40, 30],
  layer_cte_ppm_per_k: [3, 17],
  layer_moduli_gpa: [100, 100],
  layer_thicknesses_mm: [0.5, 0.5],
  reflow_delta_t_c: 100,
};

module.exports = {
  name: 'package_warpage_screen',
  title: 'Chip package warpage screen (layer-stack curvature, sagitta)',
  description: 'Bow of a bonded chip package layer stack after reflow: curvature, warpage over die and substrate diagonals.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.thermal.package_thermal.package_warpage_screen'],
  source: 'mcp-server/tools/package-warpage-screen.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'chip package warpage from CTE mismatch', intro: 'screen package bow after reflow' },
    page: {
      summary: 'Curvature of a bonded layer stack on a uniform temperature change by thin-layer beam theory, the '
        + 'warpage as the arc sagitta over the die and substrate diagonals, the CTE-mismatch strain and an optional '
        + 'caller limit.',
      basis: 'n-layer thin-beam curvature that reduces to Timoshenko 1925 for two layers, as ported by digitalmodel',
      example: 'Two 0.5 mm layers of 100 GPa with CTE 3 and 17 ppm/K on a 40 x 30 mm substrate under a 10 x 10 mm die '
        + 'heat by 100 K from the stress-free state. What are the curvature and the warpage over each diagonal?',
    },
  },
};
