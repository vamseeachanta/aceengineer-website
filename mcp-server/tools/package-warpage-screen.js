'use strict';

// Chip package warpage screen: curvature of a bonded layer stack after a temperature change, the circular-arc
// sagitta over the die and substrate diagonals and the CTE-mismatch strain. Port of
// digitalmodel.thermal.package_thermal.package_warpage_screen (part of digitalmodel#8060) with the substrate strip
// clipped at the die edge. The engine's three parallel lists (CTE, modulus, thickness) are one list of layer objects here; the
// adapter splits them. A flat stack has an infinite radius in the engine; here radius_m is null. die_layers (#8401):
// the top n layers cover only the die, and beyond it the lower layers keep their own curvature.
const { RefusedInput } = require('./common');
const { atMost, below } = require('../limits');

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
    die_layers: {
      type: 'integer', minimum: 1, maximum: 19,
      title: 'Top die-only layers [count], 1 to total − 1. Omit if all cover the substrate',
      description: '[count] number of top layers that cover only the die (1 to one fewer than the layers); omit when every layer covers the substrate',
    },
  },
};

// digitalmodel stack_curvature: zero net force and moment per unit width, strain eps0 + kappa z from the bottom face.
function stackCurvature(layers, deltaT) {
  let a11 = 0; let a12 = 0; let a22 = 0; let b1 = 0; let b2 = 0;
  let z0 = 0; let absLoad = 0;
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
    const thermal = ei * ai * deltaT;
    b1 += thermal * s1;
    b2 += thermal * s2;
    absLoad += Math.abs(thermal * s1);
    z0 = z1;
  }
  const det = a11 * a22 - a12 * a12;
  const eps0 = (b1 * a22 - b2 * a12) / det;
  // Balanced thermal moments can cancel to within the rounding error of the layer sums.
  const moment = a11 * b2 - a12 * b1;
  // Use absolute loads and the full thickness so opposite CTE signs cannot cancel the scale.
  const roundoff = 8 * layers.length * Number.EPSILON * a11 * absLoad * z0;
  const kappa = Number.isFinite(roundoff) && Math.abs(moment) <= roundoff ? 0 : moment / det;
  if (!Number.isFinite(kappa) || !Number.isFinite(eps0)) throw new RefusedInput('stack_layers: the stack curvature is not finite');
  return { kappa, midPlane: eps0 + kappa * z0 / 2.0, totalMm: z0 / MM };
}

function sagittaUm(kappa, spanM) {
  if (kappa === 0) return 0.0;
  const radius = 1.0 / Math.abs(kappa);
  const half = spanM / 2.0;
  if (!below(half, radius)) throw new RefusedInput('stack_layers: the span must be below the arc diameter; curvature too large for a sagitta');
  return (radius - Math.sqrt(radius * radius - half * half)) * 1e6;
}

// digitalmodel _stepped_warpage_um: from the centre sin(phi) grows by kappa dx, and an arc between slopes phi0 and
// phi1 rises dx (sin phi0 + sin phi1) / (cos phi0 + cos phi1); peak to valley over the half diagonal.
function steppedWarpageUm(kappaIn, kappaOut, innerM, spanM) {
  let w = 0.0; let s0 = 0.0;
  const levels = [0.0];
  for (const [kappa, dx] of [[kappaIn, innerM / 2.0], [kappaOut, (spanM - innerM) / 2.0]]) {
    const s1 = s0 + kappa * dx;
    if (!below(Math.abs(s1), 1.0)) throw new RefusedInput('stack_layers: the absolute sine of the slope must stay below 1');
    if (s0 * s1 < 0) levels.push(w + -s0 / kappa * s0 / (Math.sqrt(1.0 - s0 * s0) + 1.0));
    w += dx * (s0 + s1) / (Math.sqrt(1.0 - s0 * s0) + Math.sqrt(1.0 - s1 * s1));
    levels.push(w);
    s0 = s1;
  }
  return (Math.max(...levels) - Math.min(...levels)) * 1e6;
}

// Centre the die with long sides parallel, as in the fit check.
const sides = dims => [...dims].sort((x, y) => x - y);

function crossCheck(a) {
  if (a.die_layers === undefined) return null;
  const n = a.stack_layers.length;
  if (a.die_layers > n - 1) return `die_layers: must be a whole number from 1 to ${n - 1}, got ${a.die_layers}`;
  const die = sides(a.die_dims_mm);
  const sub = sides(a.substrate_dims_mm);
  if (die.some((d, i) => !atMost(d, sub[i]))) return 'die_dims_mm: must fit in substrate_dims_mm when die_layers is given';
  return null;
}

function compute(a) {
  const k = stackCurvature(a.stack_layers, a.reflow_delta_t_c);
  const kappa = k.kappa;
  const dDie = Math.hypot(...a.die_dims_mm);
  const dSub = Math.hypot(...a.substrate_dims_mm);
  let footprint = null;
  let wSub;
  if (a.die_layers !== undefined) {
    const lower = a.stack_layers.length - a.die_layers;
    const outside = lower === 1 ? 0.0 : stackCurvature(a.stack_layers.slice(0, lower), a.reflow_delta_t_c).kappa;
    // Follow the substrate diagonal to the first die edge. Clamp a rounding-only overfit.
    const die = sides(a.die_dims_mm);
    const sub = sides(a.substrate_dims_mm);
    const covered = dSub * Math.min(1, die[0] / sub[0], die[1] / sub[1]);
    wSub = steppedWarpageUm(kappa, outside, covered * MM, dSub * MM);
    footprint = { die_layers: a.die_layers, curvature_outside_die_1_m: outside };
  } else {
    wSub = sagittaUm(kappa, dSub * MM);
  }
  const warpage = {
    die: { diagonal_mm: dDie, warpage_um: sagittaUm(kappa, dDie * MM) },
    substrate: { diagonal_mm: dSub, warpage_um: wSub },
  };
  const ctes = a.stack_layers.map(x => x.cte_ppm_per_k);
  const mismatch = (Math.max(...ctes) - Math.min(...ctes)) * 1e-6 * Math.abs(a.reflow_delta_t_c);
  let limit;
  if (a.warpage_limit_um === undefined) {
    limit = { status: 'not established', gap: 'JEDEC JESD22-B112 limit by package size is not built in; pass warpage_limit_um' };
  } else {
    const governing = warpage.substrate.warpage_um;
    limit = { status: atMost(governing, a.warpage_limit_um) ? 'within limit' : 'exceeds limit', limit_um: a.warpage_limit_um,
      governing_warpage_um: governing, basis: 'caller limit against the substrate-diagonal warpage' };
  }
  const warnings = footprint === null ? [
    'The model assumes every layer covers the substrate span. For a smaller die, pass die_layers to model the '
      + 'lower layers beyond its edge. Actual substrate bending can extend beyond the die footprint.',
  ] : [
    `the top ${footprint.die_layers} layer(s) cover only the die: the curvature is taken as uniform up to the die edge, `
      + 'so the short edge zone where shear builds up is neglected',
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
      die_footprint: footprint,
      cte_mismatch_strain: mismatch,
      limit,
      not_established: [
        'JEDEC JESD22-B112 warpage limits by package size',
        footprint === null ? 'die smaller than substrate (local bending under the footprint)'
          : 'shear build-up zone at the die edge',
        'temperature-dependent CTE and modulus, viscoelastic mould compound',
      ],
    },
    method: 'Thin-layer beam theory: plane sections and a free thermal strain alpha_i dT in each layer give two linear '
      + 'equations (zero net force and moment) for the bottom-face strain and the curvature; for two layers this is '
      + 'Timoshenko\'s bi-metal formula (1925). Positive curvature: the top layer is convex. The die-diagonal warpage, '
      + 'and without die_layers the substrate-diagonal warpage, is the sagitta R - sqrt(R^2 - (L/2)^2). With '
      + 'die_layers n the top n layers cover only the die. Along the substrate diagonal the full stack bends inside the die footprint and the lower '
      + 'layers beyond it bend with their own stack curvature (zero for one layer), with deflection and slope '
      + 'continuous at the die edge; the substrate warpage is peak to valley along that strip. The CTE-mismatch strain is (max - min CTE) |dT|. '
      + SCREENING_NOTICE,
    references: [
      'S. Timoshenko, Analysis of bi-metal thermostats, J. Opt. Soc. Am. 11(3), 1925, pp. 233-255',
      ...(footprint === null ? ['warpage as the circular-arc sagitta over the diagonal'] : [
        'die-diagonal warpage as the circular-arc sagitta over the die diagonal',
        'substrate-diagonal warpage as the peak-to-valley deflection of the stepped curvature along the half diagonal '
          + '(full-stack arc under the die, lower-stack curvature beyond it), as digitalmodel _stepped_warpage_um (#8401)',
      ]),
    ],
    citations: [{
      code_id: 'Timoshenko 1925', revision: 'J. Opt. Soc. Am. 11(3)', section: 'pp. 233-255 (bi-metal curvature 1/rho)',
      note: 'Method locator as ported by digitalmodel thermal.package_thermal (#8060); JESD22-B112 limits are not established.',
    }],
    assumptions: [
      'Moduli are used as given: E for a beam, E / (1 - nu) for a biaxially bent plate.',
      ...(footprint === null ? [] : ['The die is centred on the substrate with the long sides parallel.']),
      'Constant CTE and modulus over the temperature change; perfect bonds; free ends.',
    ],
    validity_range: [
      'Screening of package bow after reflow; not a JESD22-B112 shadow-moire measurement.',
      '2 to 20 layers, each covering the span unless die_layers is given.',
      footprint === null ? 'Curvature below 2 / substrate diagonal (one circular arc over the substrate diagonal).'
        : 'With die_layers: the absolute sine of the slope, accumulated from the centre, below 1 at both segment ends: '
          + 'for covered length L along the substrate diagonal D, |kappa| L/2 at the die edge and '
          + '|kappa L/2 + kappa_out (D - L)/2| at the substrate corner. The die arc also requires |kappa| < 2 / die diagonal.',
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
  listTitle: 'Chip warpage',
  title: 'Chip package warpage after reflow (layer-stack curvature)',
  description: 'Bow of a bonded chip package layer stack after a temperature change: curvature, sagitta over die and substrate diagonals, CTE-mismatch strain.',
  inputSchema,
  // As the engine: die_layers below the layer count, and a die that fits in the substrate when die_layers is given.
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.thermal.package_thermal.package_warpage_screen'],
  source: 'mcp-server/tools/package-warpage-screen.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The first golden reference case (the tool example: two 0.5 mm layers of 100 GPa, CTE 3 and 17 ppm/K, heated '
        + '200 K, substrate 40 x 30 mm), worked again in this batch with Timoshenko (1925) for equal layers: '
        + '1/rho = 1.5 x 14e-6 x 200 / 1e-3 = 4.2 1/m, and the sagitta R - sqrt(R^2 - (L/2)^2) over the 50 mm substrate '
        + 'diagonal = 1316.138 um and over the 14.142 mm die diagonal = 105.023 um, the tool values. The other golden values '
        + 'are digitalmodel thermal.package_thermal.package_warpage_screen (review basis of the golden case). No published '
        + 'worked example is pinned.',
    },
    known_limits: [
      'JEDEC JESD22-B112 warpage limits by package size are not held: a pass or fail needs warpage_limit_um from the user.',
      'Constant CTE and modulus over the temperature change, perfect bonds and free ends: viscoelastic mould compound and temperature-dependent properties are not modelled.',
      'With die_layers the curvature is taken as uniform up to the die edge, so the short zone where shear builds up is neglected.',
      'A screen of bow after reflow, not a shadow-moire measurement to JESD22-B112.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'chip package warpage after reflow', intro: 'check the bow of a package layer stack' },
    page: {
      summary: 'Curvature of a bonded layer stack after cooling from reflow by thin-layer beam theory, the warpage over '
        + 'the die and substrate diagonals (arc sagitta, or the stepped deflection when only the top layers cover the '
        + 'die), the CTE-mismatch strain and a caller warpage limit.',
      basis: 'n-layer thin-beam curvature reducing to Timoshenko (1925) for two layers, as ported by digitalmodel',
      example: 'A 40 x 30 mm substrate of two equal 0.5 mm layers (E 100 GPa, CTE 3 and 17 ppm/K) under a 10 x 10 mm '
        + 'die is heated 200 K from its stress-free state. What is the curvature and the warpage over each diagonal?',
    },
  },
};
