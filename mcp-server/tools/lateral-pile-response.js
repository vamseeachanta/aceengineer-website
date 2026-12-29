'use strict';

// Head response of a laterally loaded single pile on p-y springs: Euler beam, central differences, secant iteration.
// Port of digitalmodel.geotechnical.lateral_pile_cases.run_lateral_pile_case, which builds the springs
// (py_curves.assemble_py_family / soft_clay_py for Matlock soft clay, lateral_soil_response.sand_resistance_n_per_m
// for API sand) and solves them with py_curves.solve_lateral_pile. Static loading, free head and free toe.
// This slice carries the two methods matlock_1970_soft_clay and api_sand; the PISA methods follow (#538).
const { RefusedInput } = require('./common');
const { fsum } = require('../numeric');

const DIGITALMODEL_REVISION = 'f5ca5540cf6efa904c35e0e9e5b4cb1925412363';

// digitalmodel lateral_pile_cases.DEFAULT_NUMERICS: solver settings recorded in every result, not engineering limits.
const NUMERICS = {
  nodes: 121, displacement_tolerance_m: 1e-8, force_tolerance_kn: 1e-5, max_iterations: 1000, relaxation: 0.5,
  grid_first_m: 1e-5, grid_ratio: 1.15, grid_points: 100,
};

// Fields each layer needs, by method; the schema lists no required layer fields (list size), crossCheck asks for these.
const METHOD_FIELDS = {
  matlock_1970_soft_clay: ['top_m', 'bottom_m', 'gamma_kn_m3', 'su_kpa', 'eps50', 'j'],
  api_sand: ['top_m', 'bottom_m', 'gamma_kn_m3', 'c1', 'c2', 'c3', 'k_kn_m3'],
};
const ALL_FIELDS = ['su_kpa', 'gamma_kn_m3', 'eps50', 'j', 'c1', 'c2', 'c3', 'k_kn_m3'];

// Shared field objects: the list shows each once. Depths are below mudline. The upper limits of the
// layer fields are in LAYER_MAXIMA and checked in crossCheck with the rule that each is greater than zero, and the
// head loads are bounded there (HEAD_LIMITS); this keeps the listed schema within its size.
const depth = { type: 'number', minimum: 0, maximum: 200, description: '[m]' };
const ratio = { type: 'number', minimum: 0, description: '[-]' };
const weight = { type: 'number', minimum: 0, description: '[kN/m3]' };
const LAYER_MAXIMA = {
  gamma_kn_m3: [15, 'kN/m3'], su_kpa: [1000, 'kPa'], eps50: [0.1, '-'], j: [10, '-'],
  c1: [10, '-'], c2: [10, '-'], c3: [300, '-'], k_kn_m3: [200000, 'kN/m3'],
};

const HEAD_LIMITS = { head_shear_kn: [1e5, 'kN'], head_moment_kn_m: [1e6, 'kN m'] };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['embedded_length_m', 'diameter_m', 'ei_kn_m2', 'head_shear_kn', 'soil_method', 'layers'],
  properties: {
    embedded_length_m: { type: 'number', minimum: 1, maximum: 120, description: '[m]' },
    diameter_m: { type: 'number', minimum: 0.1, maximum: 15, description: '[m]' },
    ei_kn_m2: { type: 'number', minimum: 100, maximum: 1e10, description: '[kN m2]' },
    head_shear_kn: { type: 'number', description: '[kN]' },
    head_moment_kn_m: { type: 'number', description: '[kN m]' },
    soil_method: { enum: Object.keys(METHOD_FIELDS) },
    layers: {
      type: 'array', minItems: 1,
      items: {
        type: 'object', additionalProperties: false,
        properties: {
          top_m: depth,
          bottom_m: depth,
          gamma_kn_m3: weight,
          su_kpa: { type: 'number', minimum: 0, description: '[kPa]' },
          eps50: ratio,
          j: ratio,
          c1: ratio,
          c2: ratio,
          c3: ratio,
          k_kn_m3: weight,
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
  // Layers are listed from the mudline down, each starting where the one above ends (digitalmodel refuses gaps).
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

/** py_curves.Curve.resistance_at: piecewise linear, constant tail, odd reflection. */
function resistanceAt(curve, displacement) {
  const x = Math.abs(displacement);
  const xs = curve.x;
  let lo = 0;
  let hi = xs.length;
  while (lo < hi) { // bisect_right
    const mid = (lo + hi) >> 1;
    if (x < xs[mid]) hi = mid;
    else lo = mid + 1;
  }
  let resistance;
  if (lo === xs.length) resistance = curve.p[curve.p.length - 1];
  else {
    const a = xs[lo - 1];
    const b = xs[lo];
    const pa = curve.p[lo - 1];
    const pb = curve.p[lo];
    resistance = pa + ((pb - pa) * (x - a)) / (b - a);
  }
  return displacement < 0 || Object.is(displacement, -0) ? -resistance : resistance;
}

function grid(extraSteps = 0) {
  const values = [0];
  const first = NUMERICS.grid_first_m / NUMERICS.grid_ratio ** extraSteps;
  for (let i = 0; i < NUMERICS.grid_points + extraSteps; i += 1) values.push(first * NUMERICS.grid_ratio ** i);
  return values;
}

// Validated embedded clay layers, ordered node depths and diameter in metres.
// The reported solution samples at a point. Only the interface check supplies a full node spacing.
function clayCurves(layers, depths, d, width = 0) {
  // Resolve the steep cube-root branch below 10 µm with the engine's geometric grid.
  const xs = grid(120);
  return depths.map(depth => {
    let index = 0;
    while (index + 1 < layers.length && layers[index + 1].top_m <= depth + 2 * Number.EPSILON * depth) index += 1;
    const layer = layers[index];
    let stress = 0;
    for (const item of layers.slice(0, index + 1)) {
      stress += Math.max(0, Math.min(depth, item.bottom_m) - item.top_m) * item.gamma_kn_m3;
    }
    const resistance = soil => {
      const su = soil.su_kpa;
      const pu = Math.min((3 * su + stress) * d + soil.j * su * depth, 9 * su * d);
      const yc = 2.5 * soil.eps50 * d;
      return xs.map(y => pu * Math.min(0.5 * (y / yc) ** (1 / 3), 1));
    };
    const p = resistance(layer);
    // The weighted check runs only when at most one interface cuts the interval.
    if (width > 0) {
      const above = depth - layer.top_m;
      const below = layer.bottom_m - depth;
      const neighbour = layers[above < below ? index - 1 : index + 1];
      const share = 0.5 - Math.min(above, below) / width;
      if (neighbour && share > 0) {
        const other = resistance(neighbour);
        return { x: xs, p: p.map((value, i) => value + share * (other[i] - value)) };
      }
    }
    return { x: xs, p };
  });
}

// lateral_pile_cases._sand_curves with lateral_soil_response.sand_resistance_n_per_m (static); N and N/m3 as digitalmodel.
function sandCurves(layers, depths, d) {
  const xs = grid();
  const stressAt = depth => {
    let total = 0;
    for (const item of layers) if (depth > item.top_m) total += item.gamma_kn_m3 * (Math.min(depth, item.bottom_m) - item.top_m);
    return total;
  };
  return depths.map(depth => {
    const layer = layers.find(item => item.top_m <= depth && depth <= item.bottom_m);
    const gamma = (depth > 0 ? stressAt(depth) / depth : layer.gamma_kn_m3) * 1e3;
    const k = layer.k_kn_m3 * 1e3;
    const shallow = (layer.c1 * depth + layer.c2 * d) * gamma * depth;
    const deep = layer.c3 * d * gamma * depth;
    const limit = Math.max(3 - (0.8 * depth) / d, 0.9) * Math.min(shallow, deep);
    return { x: xs, p: xs.map(y => (limit === 0 ? 0 : limit * Math.tanh((k * depth * y) / limit)) / 1e3) };
  });
}

// py_curves._band_solve: symmetric positive-definite pentadiagonal system by LDL^T.
function bandSolve(diagonal, first, second, rhs) {
  const n = diagonal.length;
  const pivots = new Array(n).fill(0);
  const l1 = new Array(n).fill(0);
  const l2 = new Array(n).fill(0);
  const forward = rhs.slice();
  for (let i = 0; i < n; i += 1) {
    if (i >= 2) l2[i] = second[i] / pivots[i - 2];
    if (i >= 1) {
      const cross = i >= 2 ? l2[i] * pivots[i - 2] * l1[i - 1] : 0;
      l1[i] = (first[i] - cross) / pivots[i - 1];
    }
    pivots[i] = diagonal[i];
    if (i >= 1) {
      pivots[i] -= l1[i] ** 2 * pivots[i - 1];
      forward[i] -= l1[i] * forward[i - 1];
    }
    if (i >= 2) {
      pivots[i] -= l2[i] ** 2 * pivots[i - 2];
      forward[i] -= l2[i] * forward[i - 2];
    }
    if (!Number.isFinite(pivots[i]) || pivots[i] <= 0) {
      throw new RefusedInput('The soil support is singular or numerically ill-conditioned for these inputs');
    }
  }
  const solution = forward.map((f, i) => f / pivots[i]);
  for (let i = n - 1; i >= 0; i -= 1) {
    if (i + 1 < n) solution[i] -= l1[i + 1] * solution[i + 1];
    if (i + 2 < n) solution[i] -= l2[i + 2] * solution[i + 2];
  }
  return solution;
}

// py_curves.solve_lateral_pile without the PISA rotational and base springs.
function solve(depths, ei, curves, shear, moment, tol) {
  const n = depths.length;
  const h = depths[n - 1] / (n - 1);
  if (curves.filter(c => c.p[1] > 0).length < 2) {
    throw new RefusedInput('The soil gives no initial support at two depths; check the layer strengths');
  }
  const weights = new Array(n).fill(h);
  weights[0] = h / 2;
  weights[n - 1] = h / 2;
  const diagonal = new Array(n).fill(0);
  const first = new Array(n).fill(0);
  const second = new Array(n).fill(0);
  const c = ei / h ** 3;
  for (let i = 1; i < n - 1; i += 1) {
    diagonal[i - 1] += c;
    diagonal[i] += 4 * c;
    diagonal[i + 1] += c;
    first[i] -= 2 * c;
    first[i + 1] -= 2 * c;
    second[i + 1] += c;
  }
  const loads = new Array(n).fill(0);
  loads[0] = shear - moment / h;
  loads[1] = moment / h;
  let y = new Array(n).fill(0);
  for (let iteration = 1; iteration <= NUMERICS.max_iterations; iteration += 1) {
    const diag = diagonal.map((dv, i) => {
      const yi = y[i];
      const k = yi ? resistanceAt(curves[i], yi) / yi : curves[i].p[1] / curves[i].x[1];
      return dv + weights[i] * k;
    });
    const candidate = bandSolve(diag, first, second, loads);
    const updated = y.map((old, i) => old + NUMERICS.relaxation * (candidate[i] - old));
    const increment = Math.max(...updated.map((v, i) => Math.abs(v - y[i])));
    y = updated;
    const reaction = curves.map((curve, i) => resistanceAt(curve, y[i]));
    const bending = new Array(n).fill(0);
    for (let i = 1; i < n - 1; i += 1) {
      const force = c * (y[i - 1] - 2 * y[i] + y[i + 1]);
      bending[i - 1] += force;
      bending[i] -= 2 * force;
      bending[i + 1] += force;
    }
    const residual = Math.max(...bending.map((b, i) => Math.abs(b + weights[i] * reaction[i] - loads[i])));
    const forces = weights.map((w, i) => w * reaction[i]);
    const forceBalance = fsum(forces) - shear;
    const momentBalance = fsum(depths.map((z, i) => z * forces[i])) - moment;
    if (increment <= NUMERICS.displacement_tolerance_m && residual <= tol && Math.abs(forceBalance) <= tol
      && Math.abs(momentBalance) <= tol * depths[n - 1]) {
      return { y, iterations: iteration, residual, forceBalance, momentBalance };
    }
  }
  throw new RefusedInput(`The p-y iteration did not converge in ${NUMERICS.max_iterations} iterations; the load may exceed the soil capacity`);
}

// Schema- and crossCheck-validated arguments. The tool fixes n and the optional clay width internally.
function meshResponse(args, n, clayWidth = 0) {
  const length = args.embedded_length_m;
  const d = args.diameter_m;
  const ei = args.ei_kn_m2;
  const moment = args.head_moment_kn_m === undefined ? 0 : args.head_moment_kn_m;
  const depths = Array.from({ length: n }, (_, i) => (length * i) / (n - 1));
  depths[n - 1] = length; // Multiplying then dividing can put the toe just outside the last layer.
  // A layer starting at or below the toe has no embedded thickness, so it gives no springs, not even at the toe node.
  const layers = args.layers.filter(layer => layer.top_m < length);
  const curves = args.soil_method === 'api_sand' ? sandCurves(layers, depths, d) : clayCurves(layers, depths, d, clayWidth);
  // On the extended clay grid, roundoff in stiff piles can exceed the absolute
  // floor. Scale by the larger of the shear and the equivalent force M/L.
  const forceTolerance = args.soil_method === 'api_sand' ? NUMERICS.force_tolerance_kn
    : Math.max(NUMERICS.force_tolerance_kn, Math.abs(args.head_shear_kn) / 1e7, Math.abs(moment) / length / 1e7);
  const solution = solve(depths, ei, curves, args.head_shear_kn, moment, forceTolerance);
  const { y } = solution;
  const h = depths[1];
  const moments = [-moment];
  for (let i = 1; i < n - 1; i += 1) moments.push((ei * (y[i - 1] - 2 * y[i] + y[i + 1])) / h ** 2);
  moments.push(0);
  let peak = 0;
  for (let i = 1; i < n; i += 1) if (Math.abs(moments[i]) > Math.abs(moments[peak])) peak = i;

  const result = {
    head_displacement_m: y[0],
    max_moment_kn_m: Math.abs(moments[peak]),
    max_moment_depth_m: depths[peak],
    iterations: solution.iterations,
    residual_kn: solution.residual,
    force_balance_kn: solution.forceBalance,
    moment_balance_kn_m: solution.momentBalance,
  };
  if (![result.head_displacement_m, result.max_moment_kn_m].every(Number.isFinite)) {
    throw new RefusedInput('The response falls outside the numeric range of this screen');
  }
  // For a locally quadratic moment profile, the second difference is M'' h².
  // A vertex half a spacing from the nearest node can add |M''| (h/2)² / 2.
  // The head is checked separately and the free toe has zero moment.
  const halfStepChange = peak === 0 ? 0 : Math.abs(moments[peak - 1] - 2 * moments[peak] + moments[peak + 1]) / 8;
  return { result, halfStepChange, forceTolerance };
}

// server.calculate applies validate(inputSchema, args) and crossCheck before this calculation.
// All geometry, loads and layer values are finite JSON numbers. Only the head moment may be omitted.
function compute(args) {
  const n = NUMERICS.nodes;
  const { result, halfStepChange, forceTolerance } = meshResponse(args, n);
  const momentTolerance = forceTolerance * args.embedded_length_m;
  const warnings = [];
  const ratio = Math.abs(result.head_displacement_m) / args.diameter_m;
  if (ratio > 0.1) {
    warnings.push(`The head displacement is ${(100 * ratio).toFixed(1)} % of the diameter: the springs are far along their backbones, `
      + 'and small-strain beam theory and the p-y method may not hold.');
  }
  const head = Math.abs(args.head_moment_kn_m ?? 0);
  if (head && result.max_moment_depth_m <= args.embedded_length_m / (n - 1)) {
    warnings.push(`The applied ${head} kN m at the head is a lower bound on the physical peak. `
      + 'A larger moment may occur between the head and the first interior node. Check a finer mesh.');
  }
  // Compare each refinement with the reported mesh. A peak between nodes can
  // move by less than 1% at each halving but more than 1% over both halvings.
  const intervals = n - 1;
  const spacing = args.embedded_length_m / intervals;
  const thin = args.layers.findIndex(layer => {
    const bottom = Math.min(layer.bottom_m, args.embedded_length_m);
    return layer.top_m < bottom && bottom - layer.top_m + 2 * Number.EPSILON * bottom < spacing;
  });
  if (thin !== -1) {
    warnings.push(`Layer ${thin + 1} has less embedded thickness than the ${Number(spacing.toPrecision(6))} m node spacing. `
      + 'The mesh may miss or overrepresent this layer. Verify the response independently before use.');
  }
  const checks = [{ nodes: 2 * intervals + 1 }];
  // Both nested meshes can assign the same interface to the deeper clay and agree within 1%.
  if (thin === -1 && args.soil_method === 'matlock_1970_soft_clay' && args.layers[1]?.top_m < args.embedded_length_m) {
    checks.push({ nodes: n, width: spacing });
  }
  checks.push({ nodes: 4 * intervals + 1 });
  let meshWarning;
  for (const { nodes, width } of checks) {
    try {
      const { result: check } = meshResponse(args, nodes, width);
      const changed = key => Math.abs(result[key] - check[key]) > 0.01 * Math.abs(check[key]);
      if (!changed('head_displacement_m') && !changed('max_moment_kn_m')) continue;
      const basis = width ? ' across a clay interface' : '';
      const sampling = width ? ' and springs weighted by the length in each clay' : '';
      meshWarning = `Mesh sensitivity${basis} exceeds 1% for head displacement or peak moment. `
        + `With ${nodes} nodes${sampling} the displacement is `
        + `${check.head_displacement_m.toPrecision(6)} m and the peak is ${check.max_moment_kn_m.toPrecision(6)} kN m `
        + `at ${Number(check.max_moment_depth_m.toPrecision(6))} m. Refine further before using the response.`;
    } catch (error) {
      if (!(error instanceof RefusedInput)) throw error;
      const label = width ? 'clay interface' : `${nodes}-node`;
      meshWarning = `The ${label} mesh check failed. Verify mesh convergence before using the response.`;
    }
    break; // The first warning already calls for refinement.
  }
  if (meshWarning) warnings.push(meshWarning);
  else if (halfStepChange > 0.01 * result.max_moment_kn_m) {
    warnings.push(`The ${n}-node mesh may miss a peak between nodes. The estimated change over half a spacing `
      + `is ${halfStepChange.toPrecision(6)} kN m, over 1% of the reported peak. Refine the mesh before using the response.`);
  }
  return {
    result,
    method: 'Free-head, free-toe Euler beam on nonlinear lateral springs, discretised by central differences on '
      + `${n} equally spaced nodes; secant stiffness iteration with relaxation ${NUMERICS.relaxation} until the displacement `
      + `increment is at most ${NUMERICS.displacement_tolerance_m} m, nodal and total force residuals at most `
      + `${Number(forceTolerance.toPrecision(12))} kN and moment imbalance at most `
      + `${Number(momentTolerance.toPrecision(12))} kN m (force tolerance times embedded length). `
      + `Springs: Matlock (1970) static soft clay, p_u = min((3 su + σ'v) D + J su z, 9 su D), `
      + "p/p_u = 0.5 (y / 2.5 ε50 D)^(1/3) up to 1; or API sand, p = A p_u tanh(k z y / (A p_u)), A = max(3 - 0.8 z/D, 0.9), "
      + "p_u = min((C1 z + C2 D) σ'v, C3 D σ'v), with σ'v integrated layer by layer. The peak is the largest absolute nodal moment, "
      + 'including the applied head moment and EI times the central-difference curvature at interior nodes.',
    references: [
      'Matlock H. (1970), Correlation for design of laterally loaded piles in soft clay, OTC 1204 (as read by digitalmodel through the OpenPile matlock_1970 notes)',
      'API RP 2A-WSD, 21st edition (2000) with Supplement 3, 6.8.2 and 6.8.3: soft-clay constants checked by digitalmodel (py_curves docstring); sand C1, C2, C3 and k are inputs',
      'Hetényi M. (1946), Beams on Elastic Foundation, equation 19a: the independent check of the beam solver in digitalmodel',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: DIGITALMODEL_REVISION,
      section: 'geotechnical.lateral_pile_cases.run_lateral_pile_case',
      note: 'Research screen. The edition of API RP 2A-WSD and API RP 2GEO compliance are not established for this tool.',
    }],
    assumptions: [
      'Static (monotonic) loading on the backbone curves; cyclic degradation is not applied.',
      'A node on a layer interface takes the deeper layer for soft clay and the upper layer for sand, as digitalmodel.',
      'Springs use zero and 220 positive samples for clay (from 5.203e-13 m) or 100 for sand (from 1e-5 m), spaced by a factor of 1.15 with linear interpolation and a constant tail.',
    ],
    validity_range: [
      'Single pile, free head and free toe. Group effects, scour, cyclic accumulation, axial-lateral coupling and design acceptance are not evaluated.',
      'The PISA monopile springs and the displacement and moment profiles are not in this version of the tool.',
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

// Invented inputs: the soft-clay base case of digitalmodel test test_lateral_pile_cases_7317.py.
const EXAMPLE = {
  embedded_length_m: 30,
  diameter_m: 1,
  ei_kn_m2: 2000000,
  head_shear_kn: 100,
  soil_method: 'matlock_1970_soft_clay',
  layers: [{ top_m: 0, bottom_m: 30, su_kpa: 20, gamma_kn_m3: 6, eps50: 0.02, j: 0.5 }],
};

module.exports = {
  name: 'lateral_pile_response',
  title: 'Lateral pile response on p-y springs',
  description: 'p-y pile head displacement (m), peak moment (kN m): Matlock soft clay or API sand, static.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.geotechnical.lateral_pile_cases.run_lateral_pile_case'],
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  source: 'mcp-server/tools/lateral-pile-response.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'lateral pile response', intro: 'solve a laterally loaded pile on p-y springs' },
    page: {
      summary: 'Head displacement, peak bending moment and its depth of a single pile under a mudline shear and moment, '
        + 'on Matlock soft-clay or API sand p-y springs over a layered profile. Research screen, static loading, no safety factor.',
      basis: 'Matlock (1970) and API sand p-y curves on an Euler beam, as implemented by digitalmodel',
      example: 'A 1 m pile, EI 2,000,000 kN m², is embedded 30 m in soft clay (su 20 kPa, γ\' 6 kN/m³, strain at half the peak stress 0.02, J 0.5). '
        + 'What are the head displacement and peak moment under 100 kN at the mudline?',
    },
  },
};
