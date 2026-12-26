'use strict';

// Chip package warpage screen: curvature of a bonded layer stack after a temperature change, the circular-arc
// sagitta over the die and substrate diagonals and the CTE-mismatch strain. Port of
// digitalmodel.thermal.package_thermal.package_warpage_screen (part of digitalmodel#8060) with the same order of
// arithmetic. The engine's three parallel lists (CTE, modulus, thickness) are one list of layer objects here; the
// adapter splits them. A flat stack has an infinite radius in the engine; here radius_m is null.
const { RefusedInput } = require('./common');

const MM = 1e-3;

const SCREENING_NOTICE = 'Screening calculation only: a one-dimensional resistance network and thin-layer beam '
  + 'warpage from caller inputs. It is not a JEDEC JESD51 thermal test or a JESD22-B112 '
  + 'warpage measurement; package sign-off needs simulation or test.';

const dims = { type: 'array', minItems: 2, maxItems: 2, items: { type: 'number', exclusiveMinimum: 0 }, description: '[mm] length, width' };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['die_dims_mm', 'substrate_dims_mm', 'stack_layers', 'reflow_delta_t_c'],
  properties: {
    die_dims_mm: dims,
    substrate_dims_mm: dims,
    stack_layers: {
      type: 'array', minItems: 2, maxItems: 20, description: 'bottom to top',
      items: {
        type: 'object', additionalProperties: false, required: ['cte_ppm_per_k', 'modulus_gpa', 'thickness_mm'],
        properties: {
          cte_ppm_per_k: { type: 'number', description: '[ppm/K]' },
          modulus_gpa: { type: 'number', exclusiveMinimum: 0, description: '[GPa]' },
          thickness_mm: { type: 'number', exclusiveMinimum: 0, description: '[mm]' },
        },
      },
    },
    reflow_delta_t_c: { type: 'number', description: '[K] from stress-free, negative on cooling' },
    warpage_limit_um: { type: 'number', exclusiveMinimum: 0, description: '[um]' },
  },
};

// digitalmodel stack_curvature: zero net force and moment per unit width, strain eps0 + kappa z from the bottom face.
function stackCurvature(layers, deltaT) {
  let a11 = 0; let a12 = 0; let a22 = 0; let b1 = 0; let b2 = 0;
  let z0 = 0;
  for (const layer of layers) {
    const ai = layer.cte_ppm_per_k * 1e-6;
    const ei = layer.modulus_gpa * 1e9;
    const ti = layer.thickness_mm * MM;
    const z1 = z0 + ti;
    const s1 = z1 - z0;
    const s2 = (z1 ** 2 - z0 ** 2) / 2.0;
    const s3 = (z1 ** 3 - z0 ** 3) / 3.0;
    a11 += ei * s1;
    a12 += ei * s2;
    a22 += ei * s3;
    b1 += ei * ai * deltaT * s1;
    b2 += ei * ai * deltaT * s2;
    z0 = z1;
  }
  const det = a11 * a22 - a12 * a12;
  const eps0 = (b1 * a22 - b2 * a12) / det;
  const kappa = (a11 * b2 - a12 * b1) / det;
  if (!Number.isFinite(kappa) || !Number.isFinite(eps0)) throw new RefusedInput('stack_layers: the stack curvature is not finite');
  return { kappa, midPlane: eps0 + kappa * z0 / 2.0, totalMm: z0 / MM };
}

function sagittaUm(kappa, spanM) {
  if (kappa === 0) return 0.0;
  const radius = 1.0 / Math.abs(kappa);
  const half = spanM / 2.0;
  if (half >= radius) throw new RefusedInput('stack_layers: the span exceeds the arc diameter; curvature too large for a sagitta');
  return (radius - Math.sqrt(radius * radius - half * half)) * 1e6;
}

function compute(a) {
  const k = stackCurvature(a.stack_layers, a.reflow_delta_t_c);
  const kappa = k.kappa;
  const warpage = {};
  for (const [key, [l, w]] of [['die', a.die_dims_mm], ['substrate', a.substrate_dims_mm]]) {
    const diag = Math.hypot(l, w);
    warpage[key] = { diagonal_mm: diag, warpage_um: sagittaUm(kappa, diag * MM) };
  }
  const ctes = a.stack_layers.map(x => x.cte_ppm_per_k);
  const mismatch = (Math.max(...ctes) - Math.min(...ctes)) * 1e-6 * Math.abs(a.reflow_delta_t_c);
  let limit;
  if (a.warpage_limit_um === undefined) {
    limit = { status: 'not established', gap: 'JEDEC JESD22-B112 limit by package size is not built in; pass warpage_limit_um' };
  } else {
    const governing = warpage.substrate.warpage_um;
    limit = { status: governing <= a.warpage_limit_um ? 'within limit' : 'exceeds limit', limit_um: a.warpage_limit_um,
      governing_warpage_um: governing, basis: 'caller limit against the substrate-diagonal warpage' };
  }
  const warnings = [
    'every layer covers the substrate span: a die smaller than its substrate bends the substrate only under its '
      + 'footprint, which is not established here',
  ];
  if (limit.status === 'exceeds limit') {
    warnings.push(`substrate-diagonal warpage ${limit.governing_warpage_um.toFixed(3)} um exceeds the limit ${limit.limit_um.toFixed(3)} um`);
  }
  return {
    result: {
      curvature_1_m: kappa,
      radius_m: kappa === 0 ? null : 1.0 / Math.abs(kappa),
      convex_side: kappa === 0 ? 'flat' : (kappa > 0 ? 'top layer' : 'bottom layer'),
      mid_plane_strain: k.midPlane,
      total_thickness_mm: k.totalMm,
      warpage,
      cte_mismatch_strain: mismatch,
      limit,
      not_established: [
        'JEDEC JESD22-B112 warpage limits by package size',
        'die smaller than substrate (local bending under the footprint)',
        'temperature-dependent CTE and modulus, viscoelastic mould compound',
      ],
    },
    method: 'Thin-layer beam theory: plane sections and a free thermal strain alpha_i dT in each layer give two linear '
      + 'equations (zero net force and moment) for the bottom-face strain and the curvature; for two layers this is '
      + 'Timoshenko\'s bi-metal formula (1925). Positive curvature: the top layer is convex. Warpage is the sagitta '
      + 'R - sqrt(R^2 - (L/2)^2) over each diagonal. The CTE-mismatch strain is (max - min CTE) |dT|. '
      + SCREENING_NOTICE,
    references: [
      'S. Timoshenko, Analysis of bi-metal thermostats, J. Opt. Soc. Am. 11(3), 1925, pp. 233-255',
      'warpage as the circular-arc sagitta over the diagonal',
    ],
    citations: [{
      code_id: 'Timoshenko 1925', revision: 'J. Opt. Soc. Am. 11(3)', section: 'pp. 233-255 (bi-metal curvature 1/rho)',
      note: 'Method locator as ported by digitalmodel thermal.package_thermal (#8060); JESD22-B112 limits are not established.',
    }],
    assumptions: [
      'Moduli are used as given: E for a beam, E / (1 - nu) for a biaxially bent plate.',
      'Constant CTE and modulus over the temperature change; perfect bonds; free ends.',
    ],
    validity_range: [
      'Screening of package bow after reflow; not a JESD22-B112 shadow-moire measurement.',
      '2 to 20 layers, each covering the span; curvature below 2 / span.',
    ],
    warnings,
  };
}

// Two equal layers of the digitalmodel #8060 engine test, heated 200 K (the engine test cools them 200 K):
// 1/rho = 1.5 x 14e-6 x 200 / 1 mm = 4.2 1/m, top layer convex. A page prompt cannot carry a negative number.
const EXAMPLE = {
  die_dims_mm: [10, 10],
  substrate_dims_mm: [40, 30],
  stack_layers: [
    { cte_ppm_per_k: 3, modulus_gpa: 100, thickness_mm: 0.5 },
    { cte_ppm_per_k: 17, modulus_gpa: 100, thickness_mm: 0.5 },
  ],
  reflow_delta_t_c: 200,
};

module.exports = {
  name: 'package_warpage_screen',
  title: 'Chip package warpage after reflow (layer-stack curvature)',
  description: 'Bow of a bonded chip package layer stack after a temperature change: curvature, sagitta over die and substrate diagonals, CTE-mismatch strain.',
  inputSchema,
  // The engine adds no cross-check beyond the schema: a die larger than its substrate is not refused there either.
  crossCheck: () => null,
  compute,
  portedFrom: ['digitalmodel.thermal.package_thermal.package_warpage_screen'],
  source: 'mcp-server/tools/package-warpage-screen.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'chip package warpage after reflow', intro: 'check the bow of a package layer stack' },
    page: {
      summary: 'Curvature of a bonded layer stack after cooling from reflow by thin-layer beam theory, the warpage as '
        + 'the arc sagitta over the die and substrate diagonals, the CTE-mismatch strain and a caller warpage limit.',
      basis: 'n-layer thin-beam curvature reducing to Timoshenko (1925) for two layers, as ported by digitalmodel',
      example: 'A 40 x 30 mm substrate of two equal 0.5 mm layers (E 100 GPa, CTE 3 and 17 ppm/K) under a 10 x 10 mm '
        + 'die is heated 200 K from its stress-free state. What is the curvature and the warpage over each diagonal?',
    },
  },
};
