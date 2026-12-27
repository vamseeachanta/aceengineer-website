'use strict';

// Head response of a laterally loaded single pile on p-y springs: Euler beam, central differences, secant iteration.
// Port of digitalmodel.geotechnical.lateral_pile_cases.run_lateral_pile_case, which builds the springs
// (py_curves.assemble_py_family / soft_clay_py for Matlock soft clay, lateral_soil_response.sand_resistance_n_per_m
// for API sand) and solves them with py_curves.solve_lateral_pile. Static loading, free head and free toe.
// This slice carries the two methods matlock_1970_soft_clay and api_sand; the PISA methods follow (#538).
const { RefusedInput, listSchema } = require('./common');
const { NUMERICS, grid, solve } = require('../lateral-pile-beam');

const DIGITALMODEL_REVISION = 'a815437f821ddabc60cea16d1d26f3f3b2512426';

// Fields each layer needs, by method; the schema lists no required layer fields (list size), crossCheck asks for these.
const METHOD_FIELDS = {
  matlock_1970_soft_clay: ['top_m', 'bottom_m', 'gamma_kn_m3', 'su_kpa', 'eps50', 'j'],
  api_sand: ['top_m', 'bottom_m', 'gamma_kn_m3', 'c1', 'c2', 'c3', 'k_kn_m3'],
};
const ALL_FIELDS = ['su_kpa', 'gamma_kn_m3', 'eps50', 'j', 'c1', 'c2', 'c3', 'k_kn_m3'];

// Shared field objects: the list shows each once (listSchema). Depths are below mudline. The upper limits of the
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

// py_curves.assemble_py_family with soft_clay_py, static branch: a node on an interface takes the deeper layer.
function clayCurves(layers, depths, d) {
  const xs = grid();
  return depths.map(depth => {
    let index = 0;
    while (index + 1 < layers.length && layers[index + 1].top_m <= depth) index += 1;
    const layer = layers[index];
    let stress = 0;
    for (const item of layers.slice(0, index + 1)) {
      stress += Math.max(0, Math.min(depth, item.bottom_m) - item.top_m) * item.gamma_kn_m3;
    }
    const su = layer.su_kpa;
    const pu = Math.min((3 * su + stress) * d + layer.j * su * depth, 9 * su * d);
    const yc = 2.5 * layer.eps50 * d;
    return { x: xs, p: xs.map(y => pu * Math.min(0.5 * (y / yc) ** (1 / 3), 1)) };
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

function compute(args) {
  const length = args.embedded_length_m;
  const d = args.diameter_m;
  const ei = args.ei_kn_m2;
  const moment = args.head_moment_kn_m === undefined ? 0 : args.head_moment_kn_m;
  const n = NUMERICS.nodes;
  const depths = Array.from({ length: n }, (_, i) => (length * i) / (n - 1));
  const curves = args.soil_method === 'api_sand' ? sandCurves(args.layers, depths, d) : clayCurves(args.layers, depths, d);
  const solution = solve(depths, ei, curves, args.head_shear_kn, moment);
  const { y } = solution;
  const h = depths[1];
  const moments = [0];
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
  const warnings = [];
  const ratio = Math.abs(y[0]) / d;
  if (ratio > 0.1) {
    warnings.push(`The head displacement is ${(100 * ratio).toFixed(1)} % of the diameter: the springs are far along their backbones, `
      + 'and small-strain beam theory and the p-y method may not hold.');
  }
  // digitalmodel sets the head-node moment to zero (moments = [0] + interior + [0]), but just below the mudline
  // the pile carries the applied moment M0, so the true peak is at least |M0|. Until the engine is fixed the value
  // stays the engine's (port rule) and a governing head moment is stated here (#553 after-merge read, CHANGES 1).
  if (Math.abs(moment) > result.max_moment_kn_m) {
    const m0 = Number(Math.abs(moment).toPrecision(6));
    const peak = Number(result.max_moment_kn_m.toPrecision(6));
    warnings.push(`The peak moment excludes the applied head moment of ${m0} kN m at the mudline (0 m): the bending moment there `
      + `is ${m0} kN m, above the reported ${peak} kN m at ${result.max_moment_depth_m} m. Use ${m0} kN m at 0 m as the peak moment.`);
  }
  return {
    result,
    method: 'Free-head, free-toe Euler beam on nonlinear lateral springs, discretised by central differences on '
      + `${n} equally spaced nodes; secant stiffness iteration with relaxation ${NUMERICS.relaxation} until the displacement `
      + `increment is at most ${NUMERICS.displacement_tolerance_m} m and the nodal, force and moment residuals at most `
      + `${NUMERICS.force_tolerance_kn} kN. Springs: Matlock (1970) static soft clay, p_u = min((3 su + σ'v) D + J su z, 9 su D), `
      + "p/p_u = 0.5 (y / 2.5 ε50 D)^(1/3) up to 1; or API sand, p = A p_u tanh(k z y / (A p_u)), A = max(3 - 0.8 z/D, 0.9), "
      + "p_u = min((C1 z + C2 D) σ'v, C3 D σ'v), with σ'v integrated layer by layer. The peak moment is EI times the central-difference curvature at the interior nodes; "
      + 'the head node is taken as zero, as digitalmodel, so a larger applied head moment is stated in a warning.',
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
      'Spring curves are sampled at 101 displacements, at 0 m and at 100 displacements from 1e-5 m rising by a factor 1.15, and held constant beyond the last.',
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
  listSchema: listSchema(inputSchema, { z: depth, r: ratio, w: weight }),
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
