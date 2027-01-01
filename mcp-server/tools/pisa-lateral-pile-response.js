'use strict';

// Head response of a monopile on the PISA distributed lateral load (p-y) springs: Euler beam, central differences,
// secant iteration. Port of digitalmodel.geotechnical.lateral_pile_cases.run_lateral_pile_case with
// soil.pisa_components = 'distributed_load' (springs: lateral_pile_cases._pisa_curves and pisa_py.pisa_cowden_clay_py,
// pisa_bothkennar_clay_py and pisa_dunkirk_sand_py; solver py_curves.solve_lateral_pile). The PISA distributed moment,
// base shear and base moment springs are not applied (#538). A separate tool from lateral_pile_response, so that its
// fields fit the per-tool tools/list budget.
const { RefusedInput } = require('./common');
const { below, exceeds } = require('../limits');
const { validate } = require('../validate');
const { NUMERICS, solve, resistanceAt } = require('../lateral-pile-beam');

const DIGITALMODEL_REVISION = 'c32c6eb67d78';

// Screening assumptions for the mesh check, separate from the equilibrium tolerances: the largest change in head
// displacement and peak moment relative to each finer grid, and the check solve's force tolerance per kN of load.
const MESH_TOLERANCE = 0.01;
const CHECK_FORCE_SCALE = 1e-6;
const SIGN = 'For shear H at height e above the mudline, enter M = -H e. Positive M opposes positive shear.';
// An opposing moment is refused: the head displacements from H and from M cancel, and one halving of the node spacing
// cannot bound the error of their difference (a 0.30% change hid a 4.69% error in the second reader's round 7 case).
const OPPOSING = 'A head moment that opposes the shear (H and M of the same sign) is refused: the displacements from H and M '
  + 'cancel, and the mesh check cannot establish the accuracy of their difference.';
const SAND_RANGE = 'Dunkirk sand calibration (Burd et al. 2020, Table 6) covers L/D from 2 to 6 and relative density from 45% to 90%.';

// pisa_py.CALIBRATION_SOURCES (Byrne et al. 2020, Burd et al. 2020 and OpenPile 1.0.3).
const CLAY = {
  pisa_cowden_clay_py: { name: 'Cowden', v_pu: 241.4, k_p1: 10.6, k_p2: -1.650, n_p1: 0.9390, n_p2: -0.03345, p_u1: 10.7, p_u2: -7.101, p_u_decay: -0.3085 },
  pisa_bothkennar_clay_py: { name: 'Bothkennar', v_pu: 173.8, k_p1: 12.05, k_p2: -1.547, n_p1: 0.7204, n_p2: -0.002679, p_u1: 7.743, p_u2: -3.945, p_u_decay: -0.8456 },
};
const SAND = {
  v_pu_0: 146.1, v_pu_dr: -92.11, k_p1_0: 8.731, k_p1_dr: -0.6982, k_p2: -0.9178, n_p_0: 0.917, n_p_dr: 0.06193,
  p_u1_0: 0.3667, p_u1_dr: 25.89, p_u2_0: 0.3375, p_u2_dr: -8.9,
};
// Concentrate points near the origin where the default 16 fractions miss the steep initial response.
// Matches numerics.pisa_normalized_displacements in the parity adapter.
const FRACTIONS = Array.from({ length: 1024 }, (_, i) => ((i + 1) / 1024) ** 4);

// Fields each layer needs, by method (lateral_pile_cases._PISA_INPUTS); crossCheck asks for these, no defaults.
const METHOD_FIELDS = {
  pisa_cowden_clay_py: ['top_m', 'bottom_m', 'su_kpa', 'g0_kpa'],
  pisa_bothkennar_clay_py: ['top_m', 'bottom_m', 'su_kpa', 'g0_kpa'],
  pisa_dunkirk_sand_py: ['top_m', 'bottom_m', 'gamma_kn_m3', 'relative_density', 'g0_kpa'],
};
const ALL_FIELDS = ['su_kpa', 'g0_kpa', 'gamma_kn_m3', 'relative_density'];
const LAYER_MAXIMA = { su_kpa: [1000, 'kPa'], g0_kpa: [1e6, 'kPa'], gamma_kn_m3: [15, 'kN/m3'] };
const HEAD_LIMITS = { head_shear_kn: [1e5, 'kN'], head_moment_kn_m: [1e6, 'kN m'] };

const depth = { type: 'number', minimum: 0, maximum: 200, description: '[m]' };
const kpa = { type: 'number', minimum: 0, description: '[kPa]' };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['embedded_length_m', 'diameter_m', 'ei_kn_m2', 'head_shear_kn', 'soil_method', 'layers'],
  properties: {
    embedded_length_m: { type: 'number', minimum: 1, maximum: 120, description: '[m]' },
    diameter_m: { type: 'number', minimum: 0.1, maximum: 15, description: '[m]' },
    ei_kn_m2: { type: 'number', minimum: 100, maximum: 1e10, description: '[kN m2]' },
    head_shear_kn: { type: 'number', description: '[kN]' },
    head_moment_kn_m: { type: 'number', description: SIGN + ' [kN m]' },
    soil_method: { enum: Object.keys(METHOD_FIELDS) },
    layers: {
      type: 'array', minItems: 1,
      items: {
        type: 'object', additionalProperties: false,
        properties: {
          top_m: depth,
          bottom_m: depth,
          su_kpa: kpa,
          g0_kpa: kpa,
          gamma_kn_m3: { type: 'number', minimum: 0, description: '[kN/m3]' },
          relative_density: { type: 'number', minimum: 0, maximum: 1, description: '[-]' },
        },
      },
    },
  },
};

function crossCheck(args) {
  for (const [name, [limit, unit]] of Object.entries(HEAD_LIMITS)) {
    if (name in args && Math.abs(args[name]) > limit) {
      return `${name}: must be between -${limit} and ${limit} [${unit}]; received ${args[name]}`;
    }
  }
  if (Math.sign(args.head_shear_kn) * Math.sign(args.head_moment_kn_m ?? 0) > 0) {
    return `head_moment_kn_m: ${OPPOSING} ${SIGN}`;
  }
  if (args.layers.length > 20) return 'layers: at most 20 layers';
  const method = args.soil_method;
  const needed = METHOD_FIELDS[method];
  for (const [index, layer] of args.layers.entries()) {
    const missing = needed.filter(name => !(name in layer));
    if (missing.length) return `layers[${index}]: ${method} needs ${missing.join(', ')}; there are no defaults`;
    const other = ALL_FIELDS.find(name => name in layer && !needed.includes(name));
    if (other) return `layers[${index}]: ${other} is not an input of ${method}`;
    if (!(layer.bottom_m > layer.top_m)) return `layers[${index}]: bottom_m must be below top_m`;
    for (const [name, [maximum, unit]] of Object.entries(LAYER_MAXIMA)) {
      if (name in layer && !(layer[name] > 0 && layer[name] <= maximum)) {
        return `layers[${index}].${name}: must be greater than 0 and at most ${maximum} [${unit}]; received ${layer[name]}`;
      }
    }
  }
  if (args.layers[0].top_m !== 0) return 'layers: the first layer must start at the mudline (top_m = 0)';
  for (let i = 1; i < args.layers.length; i += 1) {
    if (args.layers[i].top_m !== args.layers[i - 1].bottom_m) {
      return `layers[${i}]: top_m must equal bottom_m of the layer above; list the layers from the mudline down, without gaps or overlaps`;
    }
  }
  if (args.layers[args.layers.length - 1].bottom_m < args.embedded_length_m) {
    return 'layers: the layers must cover the embedded length; extend the last layer to embedded_length_m or below';
  }
  return null;
}

// pisa_py.pisa_conic: normalised resistance of the PISA four-parameter conic; refused where it is not defined.
function conic(x, xu, n, k, yu) {
  if (x >= xu) return yu;
  const a = 1 - 2 * n;
  const b = (2 * n * x) / xu - (1 - n) * (1 + (x * k) / yu);
  const c = x * (k / yu) * (1 - n) - n * (x / xu) ** 2;
  return (yu * 2 * c) / (-b + Math.sqrt(b * b - 4 * a * c));
}

// pisa_py._curve: conic points at FRACTIONS of v_u, scaled to m and kN/m.
function curve(xu, n, k, yu, displacementScale, resistanceScale) {
  if (!(n >= 0 && n < 1)) throw new RefusedInput(`not established: the PISA conic curvature n = ${n} is outside [0, 1) here`);
  if (!(Number.isFinite(k) && k >= (yu / xu) * (1 - 1e-12))) {
    throw new RefusedInput(`not established: the PISA conic needs initial stiffness k = ${k} above p_u/v_u = ${yu / xu}`);
  }
  // Validate once per spring and fill the refined grid without intermediate arrays.
  const x = new Float64Array(FRACTIONS.length + 1);
  const p = new Float64Array(x.length);
  for (let i = 0; i < FRACTIONS.length; i += 1) {
    const v = FRACTIONS[i] * xu;
    x[i + 1] = v * displacementScale;
    p[i + 1] = conic(v, xu, n, k, yu) * resistanceScale;
  }
  return { x, p };
}

// Takes the validated calibration, contiguous layers, diameter and length, with a uniform depth grid from compute.
// As in lateral_pile_cases._pisa_curves, an interface node takes the upper layer and sigma'_v integrates each layer.
// With splitAtInterfaces (the mesh check only), each node's interval is shared among the layers it crosses.
function pisaCurves(method, layers, depths, d, length, splitAtInterfaces) {
  const nodeLayers = depths.map(z => {
    const layer = layers.find(item => item.top_m <= z && z <= item.bottom_m);
    // A node a rounding step below the last layer (e.g. 30.03 * 120 / 120 = 30.030000000000005): refused, as digitalmodel.
    if (!layer) throw new RefusedInput(`${method} layers do not cover depth ${Number(z.toPrecision(6))} m; extend the last layer slightly below embedded_length_m`);
    return layer;
  });
  // Count only springs that use the layer's properties. Sand has zero resistance at the mudline.
  const firstSpring = method in CLAY ? 0 : 1;
  const missed = layers.findIndex(layer => layer.top_m < length && !nodeLayers.includes(layer, firstSpring));
  if (missed !== -1) {
    const { top_m, bottom_m } = layers[missed];
    throw new RefusedInput(`layers[${missed}] (${top_m} to ${bottom_m} m): no spring node represents this layer on the ${depths.length}-node grid. Use a finer beam mesh in a separate analysis`);
  }
  // z is a grid depth. For the mesh check, the layer can occupy only part of this node's interval.
  const spring = (z, layer) => {
    const zd = z / d;
    if (method in CLAY) {
      const c = CLAY[method];
      const k = c.k_p1 + c.k_p2 * zd;
      const n = c.n_p1 + c.n_p2 * zd;
      const pu = c.p_u1 + c.p_u2 * Math.exp(c.p_u_decay * zd);
      if (pu <= 0 || k <= pu / c.v_pu) {
        throw new RefusedInput(`not established: the ${c.name} calibration gives k = ${k.toPrecision(4)}, p_u = ${pu.toPrecision(4)} at z/D = ${zd.toPrecision(4)}`);
      }
      return curve(c.v_pu, n, k, pu, (layer.su_kpa * d) / layer.g0_kpa, layer.su_kpa * d);
    }
    let sigma = 0;
    for (const item of layers) if (z > item.top_m) sigma += item.gamma_kn_m3 * (Math.min(z, item.bottom_m) - item.top_m);
    if (sigma === 0) return { x: [0, 1], p: [0, 0] };
    const s = SAND;
    const dr = layer.relative_density;
    const vu = s.v_pu_0 + s.v_pu_dr * dr;
    const k = s.k_p1_0 + s.k_p1_dr * dr + s.k_p2 * zd;
    const n = s.n_p_0 + s.n_p_dr * dr;
    const pu = s.p_u1_0 + s.p_u1_dr * dr + ((s.p_u2_0 + s.p_u2_dr * dr) * z) / length;
    if (pu <= 0 || k <= pu / vu) {
      throw new RefusedInput(`not established: the Dunkirk sand calibration gives k = ${k.toPrecision(4)}, p_u = ${pu.toPrecision(4)} at z/D = ${zd.toPrecision(4)}`);
    }
    return curve(vu, n, k, pu, (sigma * d) / layer.g0_kpa, sigma * d);
  };
  const curves = depths.map((z, i) => spring(z, nodeLayers[i]));
  if (!splitAtInterfaces) return curves;
  // The beam gives each node the interval between adjacent midpoints, clipped at the head and toe.
  // Split that interval at every soil interface. The union of the knots preserves each piecewise
  // linear backbone exactly, so the beam's usual width times the mean resistance sums the reactions.
  return curves.map((original, i) => {
    const z = depths[i];
    const top = i === 0 ? 0 : (depths[i - 1] + z) / 2;
    const bottom = i === depths.length - 1 ? length : (z + depths[i + 1]) / 2;
    if (nodeLayers[i].top_m <= top && bottom <= nodeLayers[i].bottom_m) return original;
    const parts = layers.filter(layer => layer.top_m < bottom && layer.bottom_m > top).map(layer => ({
      fraction: (Math.min(bottom, layer.bottom_m) - Math.max(top, layer.top_m)) / (bottom - top),
      backbone: layer === nodeLayers[i] ? original : spring(z, layer),
    }));
    const x = [...new Set(parts.flatMap(({ backbone }) => Array.from(backbone.x)))].sort((a, b) => a - b);
    const p = x.map(v => parts.reduce((sum, part) => sum + part.fraction * resistanceAt(part.backbone, v), 0));
    return { x, p };
  });
}

// Accept the published JSON schema and the load and contiguous layer bounds in crossCheck.
function compute(args) {
  // Direct callers use the same JSON schema and layer/load checks as tools/call.
  const invalid = validate(inputSchema, args) || crossCheck(args);
  if (invalid) throw new RefusedInput(invalid);
  const length = args.embedded_length_m;
  const d = args.diameter_m;
  const ei = args.ei_kn_m2;
  const moment = args.head_moment_kn_m === undefined ? 0 : args.head_moment_kn_m;
  const n = NUMERICS.nodes;
  // One sampled resistance curve per beam depth. The result uses the digitalmodel grid of n nodes and its tolerances.
  const response = (nodes, splitAtInterfaces, forceTolerance) => {
    const depths = Array.from({ length: nodes }, (_, i) => (length * i) / (nodes - 1));
    const springs = pisaCurves(args.soil_method, args.layers, depths, d, length, splitAtInterfaces);
    const solution = solve(depths, ei, springs, args.head_shear_kn, moment, forceTolerance);
    const { y } = solution;
    const h = depths[1];
    const moments = [-moment]; // Natural boundary condition EI y''(0) = -M.
    for (let i = 1; i < nodes - 1; i += 1) moments.push((ei * (y[i - 1] - 2 * y[i] + y[i + 1])) / h ** 2);
    moments.push(0);
    let peak = 0;
    for (let i = 1; i < nodes; i += 1) if (Math.abs(moments[i]) > Math.abs(moments[peak])) peak = i;
    if (![y[0], moments[peak]].every(Number.isFinite)) {
      throw new RefusedInput('The response falls outside the numeric range of this screen');
    }
    return {
      head_displacement_m: y[0],
      max_moment_kn_m: Math.abs(moments[peak]),
      max_moment_depth_m: depths[peak],
      iterations: solution.iterations,
      residual_kn: solution.residual,
      force_balance_kn: solution.forceBalance,
      moment_balance_kn_m: solution.momentBalance,
    };
  };
  const result = response(n);
  // Compare the returned grid directly with each refinement. At soil interfaces two successive changes
  // below the limit can add up to more than the limit. Layers below the toe do not affect the beam.
  const refinements = args.layers[0].bottom_m < length ? [2, 4] : [2];
  const load = Math.abs(args.head_shear_kn) + Math.abs(moment) / length;
  const checkTolerance = Math.max(NUMERICS.force_tolerance_kn, CHECK_FORCE_SCALE * load);
  for (const factor of refinements) {
    const nodes = factor * (n - 1) + 1;
    const check = response(nodes, true, checkTolerance);
    for (const field of ['head_displacement_m', 'max_moment_kn_m']) {
      if (exceeds(Math.abs(result[field] - check[field]), MESH_TOLERANCE * Math.abs(check[field]))) {
        throw new RefusedInput(`not established: the check on ${nodes} nodes changes ${field} by more than ${100 * MESH_TOLERANCE}%. Use a finer beam mesh in a separate analysis`);
      }
    }
    if (exceeds(Math.abs(result.max_moment_depth_m - check.max_moment_depth_m), length / (n - 1))) {
      throw new RefusedInput(`not established: the check on ${nodes} nodes moves the peak moment by more than one original node spacing. Use a finer beam mesh in a separate analysis`);
    }
  }
  const warnings = [];
  const ratio = Math.abs(result.head_displacement_m) / d;
  if (ratio > 0.1) {
    warnings.push(`The head displacement is ${(100 * ratio).toFixed(1)} % of the diameter: the springs are far along their backbones, `
      + 'and small-strain beam theory may not hold.');
  }
  if (args.soil_method === 'pisa_dunkirk_sand_py') {
    const ld = length / d;
    if (below(ld, 2) || exceeds(ld, 6)) {
      warnings.push(`Dunkirk sand extrapolation. L/D = ${ld} is outside the calibrated range of 2 to 6.`);
    }
    args.layers.forEach(({ relative_density: dr }, i) => {
      if (below(dr, 0.45) || exceeds(dr, 0.90)) {
        warnings.push(`Dunkirk sand extrapolation. Layer ${i + 1} relative density ${dr} is outside 0.45 to 0.90 (45% to 90%).`);
      }
    });
  }
  return {
    result,
    method: 'Free-head, free-toe Euler beam on the PISA distributed lateral load springs only, discretised by central '
      + `differences on ${n} equally spaced nodes. Secant stiffness iteration uses relaxation ${NUMERICS.relaxation}. `
      + `The displacement increment must be at most ${NUMERICS.displacement_tolerance_m} m. `
      + `On the returned grid the largest absolute nodal residual and absolute force imbalance must each be at most ${NUMERICS.force_tolerance_kn.toExponential()} kN. `
      + `The absolute moment imbalance must be at most ${NUMERICS.force_tolerance_kn.toExponential()} kN × L (kN m), where L is the embedded length in metres. `
      + `The mesh check repeats the solve on ${2 * n - 1} nodes and, for a soil interface above the toe, also on ${4 * (n - 1) + 1} nodes. `
      + "Each check weights the soils' resistances by their shares of each spring interval and uses a "
      + `force tolerance of ${CHECK_FORCE_SCALE.toExponential()} times (|H| + |M|/L) (at least the tolerance above). `
      + 'On each finer grid the moment limit equals that grid’s force tolerance times L. '
      + `On every check, the original head displacement and peak moment must each lie within ${100 * MESH_TOLERANCE}% of the check values, and the peak depth within one node spacing (L/${n - 1}). `
      + 'Each spring follows the PISA four-parameter conic, -n (p/p_u - v/v_u)² + (1 - n) (p/p_u - v k/p_u) (p/p_u - 1) = 0, '
      + "in normalised form; Cowden and Bothkennar clay normalise p by su D and v by su D/G0 (k, n linear in z/D, p_u exponential "
      + "in z/D); Dunkirk sand normalises by σ'v D and σ'v D/G0 (parameters linear in relative density, p_u linear in z/L), with "
      + "σ'v integrated layer by layer. Springs use linear interpolation at 1,024 fractions (i/1024)^4 of v_u. "
      + SIGN + ' ' + OPPOSING + ' The peak is the largest absolute moment across the head (-M), interior nodes (EI times curvature) and free toe (zero).',
    references: [
      'Cowden till, Byrne et al. (2020), Géotechnique 70(11), Table 4, second stage, p. 1040, doi:10.1680/jgeot.18.P.255. Checked first-hand in digitalmodel.',
      'Dunkirk sand, Burd et al. (2020), Géotechnique 70(11), Table 6, p. 1060, doi:10.1680/jgeot.18.P.277. Checked first-hand in digitalmodel.',
      'Bothkennar clay, cited by digitalmodel through OpenPile 1.0.3 bothkennar_clay.',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: DIGITALMODEL_REVISION,
      section: 'geotechnical.lateral_pile_cases.run_lateral_pile_case (pisa_components = distributed_load)',
      note: 'Research screen. No comparison with a published field test or 3D finite element benchmark is made in digitalmodel.',
    }],
    assumptions: [
      'Static (monotonic) loading on the backbone curves.',
      'A node on a layer interface takes the upper layer, as in digitalmodel. Each layer along the pile must supply a spring. The zero sand spring at the mudline does not count.',
      `The ${100 * MESH_TOLERANCE}% mesh check limit is a screening assumption. It bounds the change relative to each check grid and does not prove convergence.`,
      'Each layer gives its own su (clay) or effective unit weight and relative density (sand) and its own G0; none has a default.',
    ],
    validity_range: [
      'Distributed lateral load springs only: the PISA distributed moment, base shear and base moment springs are not applied, so the result does not reproduce a PISA monopile analysis and understates the support of a short, rigid pile.',
      'Single pile, free head and free toe. Group effects, scour, cyclic accumulation and design acceptance are not evaluated.',
      SAND_RANGE + ' The load height range is 5 to 15 diameters. Check it separately for the applied load system.',
      'No safety factor or allowable displacement is applied; the result approves no design.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'ei_kn_m2', unit: 'kN m2', low: 1e3, high: 5e9,
    basis: 'a 0.3 m steel pipe pile has EI of about 2e4 kN m2 and a 10 m monopile about 1e9 kN m2',
    hint: 'EI in N m2 must be divided by 1000; in MN m2 multiplied by 1000.',
  },
];

// Invented inputs: the two-layer clay profile of digitalmodel test test_lateral_pile_pisa_7317.py, at 2,000 kN.
const EXAMPLE = {
  embedded_length_m: 32,
  diameter_m: 8,
  ei_kn_m2: 3000000000,
  head_shear_kn: 2000,
  soil_method: 'pisa_cowden_clay_py',
  layers: [
    { top_m: 0, bottom_m: 12, su_kpa: 80, g0_kpa: 50000 },
    { top_m: 12, bottom_m: 32, su_kpa: 120, g0_kpa: 50000 },
  ],
};

module.exports = {
  name: 'pisa_lateral_pile_response',
  title: 'Monopile on PISA p-y springs',
  description: 'Monopile head displacement (m), peak moment (kN m) on PISA p-y springs only, static.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.geotechnical.lateral_pile_cases.run_lateral_pile_case'],
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'Cowden example, direct conic evaluation by bisection and Newton equilibrium on 121 nodes, 1.182228 mm and 9169.605 kN m.',
    },
    known_limits: [
      'Omitting distributed moment, base shear and base moment springs understates support for short rigid piles.',
      'The mesh check uses half spacing and, for interfaces above the toe, quarter spacing. It does not prove convergence.',
    ],
  },
  source: 'mcp-server/tools/pisa-lateral-pile-response.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'PISA monopile response', intro: 'solve a monopile on PISA p-y springs' },
    page: {
      summary: 'Head displacement, peak bending moment and its depth of a monopile under a mudline shear and moment, on the '
        + 'PISA distributed lateral load springs over a layered profile (Cowden or Bothkennar clay, Dunkirk sand). Research '
        + 'screen, static loading, no moment or base springs, no safety factor. ' + SIGN + ' ' + OPPOSING + ' ' + SAND_RANGE,
      basis: 'PISA (2020) p-y conic on an Euler beam, as implemented by digitalmodel',
      example: 'An 8 m monopile, EI 3,000,000,000 kN m², is embedded 32 m in clay (su 80 kPa to 12 m, then 120 kPa; G0 50,000 kPa). '
        + 'What are the head displacement and peak moment under 2,000 kN at the mudline on the Cowden PISA p-y springs?',
    },
  },
};
