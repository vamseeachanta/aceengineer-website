'use strict';

// Axial load-displacement curve of a single pile in compression from t-z and Q-z springs.
// Port of digitalmodel.geotechnical.pile_load_displacement.load_displacement_curve and
// head_displacement_at_load, with the springs of digitalmodel.geotechnical.pile_load_transfer
// (tz_curve, qz_curve, mobilised). Engine issue: vamseeachanta/digitalmodel#7316.
const { RefusedInput, EDITION_NOT_ESTABLISHED } = require('./common');

// pile_load_transfer: t-z and Q-z ordinates as held by digitalmodel (values only). digitalmodel cites
// API RP 2GEO Sec. 8.4; that locator and the values were not checked against the published text.
const TZ_CLAY = [[0.0, 0.0], [0.0016, 0.30], [0.0031, 0.50], [0.0057, 0.75], [0.0080, 0.90], [0.0100, 1.00]];
const TZ_CLAY_RESIDUAL_Z_OVER_D = 0.0200;
const SAND_TZ_PEAK_M = 0.00254;
const QZ = [[0.0, 0.0], [0.002, 0.25], [0.013, 0.50], [0.042, 0.75], [0.073, 0.90], [0.100, 1.00]];
// pile_load_displacement: iteration limits of the element marching.
const MAX_ITERATIONS = 200;
const TOLERANCE_M = 1e-14;
// Tool rules (not in the engine): each layer is split into equal elements no longer than 0.5 m
// and no longer than MAX_LAMBDA_H / lambda, lambda = sqrt(k p / EA) with k the initial t-z slope,
// so that the march is not coarse on a compressible pile. Above MAX_ELEMENTS the call is refused.
const MAX_ELEMENT_M = 0.5;
const MAX_LAMBDA_H = 0.1;
const MAX_ELEMENTS = 3000;
const MAX_EMBEDDED_M = 150;
// The bisected head load must match the load asked for to this relative tolerance.
const LOAD_TOLERANCE = 1e-9;

const layer = {
  type: 'object',
  additionalProperties: false,
  required: ['thickness_m', 'soil_type', 'tmax_kpa'],
  properties: {
    thickness_m: { type: 'number', minimum: 0.1, maximum: 100, description: '[m]' },
    soil_type: { enum: ['clay', 'sand'] },
    tmax_kpa: { type: 'number', minimum: 0.1, maximum: 500, description: 'Peak shaft friction [kPa]' },
    residual_ratio: { type: 'number', minimum: 0.7, maximum: 0.9, description: 't_res/tmax [-]' },
  },
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['ea_kn', 'diameter_m', 'tip_area_m2', 'end_bearing_kpa', 'layers'],
  properties: {
    ea_kn: { type: 'number', minimum: 1e4, maximum: 1e9, description: 'EA [kN]' },
    diameter_m: { type: 'number', minimum: 0.1, maximum: 5, description: '[m]' },
    tip_area_m2: { type: 'number', minimum: 0.001, maximum: 20, description: '[m2]' },
    end_bearing_kpa: { type: 'number', minimum: 1, maximum: 20000, description: 'q [kPa]' },
    layers: { type: 'array', minItems: 1, maxItems: 40, items: layer },
    free_length_m: { type: 'number', minimum: 0, maximum: 500, description: 'Default 0 [m]' },
    head_load_kn: { type: 'number', minimum: 1, maximum: 1e6, description: '[kN]' },
  },
};

function crossCheck(args) {
  for (const [i, l] of args.layers.entries()) {
    if (l.soil_type === 'clay' && l.residual_ratio === undefined) {
      return `layers[${i}].residual_ratio: clay needs t_res/tmax, 0.70 to 0.90. The digitalmodel curves (API RP 2GEO Sec. 8.4 assumed, not checked) set a range, not a value`;
    }
    if (l.soil_type === 'sand' && l.residual_ratio !== undefined) {
      return `layers[${i}].residual_ratio: give it for clay only. The sand t-z curve has no residual branch`;
    }
  }
  const embedded = args.layers.reduce((sum, l) => sum + l.thickness_m, 0);
  if (embedded > MAX_EMBEDDED_M) return `layers: embedded length is at most ${MAX_EMBEDDED_M} m in this tool`;
  return null;
}

// Elements per layer: no longer than 0.5 m, and lambda h <= MAX_LAMBDA_H on the initial t-z slope.
// Domain: args already checked by the server against inputSchema (finite numbers inside the bounds;
// null, booleans, text, lists and objects refused there), and by crossCheck.
function elementCounts(args) {
  const perimeter = Math.PI * args.diameter_m;
  return args.layers.map(l => {
    const [, [z1, t1]] = tzCurve(l, args.diameter_m);
    const lambda = Math.sqrt((t1 / z1) * perimeter / args.ea_kn);
    const longest = Math.min(MAX_ELEMENT_M, MAX_LAMBDA_H / lambda);
    return Math.max(1, Math.ceil(l.thickness_m / longest));
  });
}

// pile_load_transfer.tz_curve and qz_curve.
function tzCurve(l, d) {
  const tmax = l.tmax_kpa;
  if (l.soil_type === 'sand') return [[0.0, 0.0], [SAND_TZ_PEAK_M, tmax]];
  return [...TZ_CLAY.map(([z, t]) => [z * d, t * tmax]), [TZ_CLAY_RESIDUAL_Z_OVER_D * d, l.residual_ratio * tmax]];
}

const qzCurve = (d, qMax) => QZ.map(([z, q]) => [z * d, q * qMax]);

// pile_load_transfer.mobilised: linear between points, constant beyond the last.
function mobilised(curve, z) {
  if (z >= curve[curve.length - 1][0]) return curve[curve.length - 1][1];
  let index = 0;
  while (index < curve.length && curve[index][0] <= z) index += 1;
  const [z0, v0] = curve[index - 1];
  const [z1, v1] = curve[index];
  return v0 + (v1 - v0) * (z - z0) / (z1 - z0);
}

// pile_load_displacement._march: head load and displacement for one tip displacement.
function march(segments, tip, ea, tipDisplacement, freeLength) {
  let force = mobilised(tip, tipDisplacement);
  const tipForce = force;
  let z = tipDisplacement;
  let shaft = 0;
  for (let s = segments.length - 1; s >= 0; s -= 1) {
    const { thickness_m: h, perimeter_m: p, tz } = segments[s];
    let zMid = z;
    let converged = false;
    for (let i = 0; i < MAX_ITERATIONS; i += 1) {
      const friction = mobilised(tz, zMid) * p * h;
      const zTop = z + (2.0 * force + friction) / 2.0 * h / ea;
      const newMid = 0.5 * (z + zTop);
      if (Math.abs(newMid - zMid) <= TOLERANCE_M + 1e-12 * Math.abs(newMid)) {
        zMid = newMid;
        converged = true;
        break;
      }
      zMid = newMid;
    }
    if (!converged) throw new RefusedInput('An element displacement did not converge. Check ea_kn against the shaft friction');
    const friction = mobilised(tz, zMid) * p * h;
    z += (2.0 * force + friction) / 2.0 * h / ea;
    force += friction;
    shaft += friction;
  }
  return {
    tip_displacement_m: tipDisplacement, tip_kn: tipForce, shaft_kn: shaft, head_load_kn: force,
    mudline_displacement_m: z, head_displacement_m: z + force * freeLength / ea,
  };
}

// pile_load_displacement.head_displacement_at_load: bisection on the rising branch.
function atLoad(points, peak, model, target) {
  if (target > peak) {
    return { status: 'not established', head_load_kn: target, head_displacement_m: null, unresolved: false };
  }
  let low = 0.0;
  let high = null;
  for (const point of points) {
    if (point.head_load_kn >= target) {
      high = point.tip_displacement_m;
      break;
    }
    low = point.tip_displacement_m;
  }
  const run = z => march(model.segments, model.tip, model.ea, z, model.free);
  for (let i = 0; i < 200; i += 1) {
    const mid = 0.5 * (low + high);
    if (run(mid).head_load_kn < target) low = mid;
    else high = mid;
    // Relative stop only: an absolute floor would stop the bracket near 1e-15 m, short of the tip displacement
    // that a long or compressible pile needs for a small head load (second reader, PR #618 round 2).
    if (high - low <= 1e-13 * high) break;
  }
  const found = run(high);
  // Guard (digitalmodel has the same 1e-9 check since #8160): if the 200 bisection steps end on a head load
  // that is not the one asked for, the head displacement is not reported.
  if (!(Math.abs(found.head_load_kn - target) <= LOAD_TOLERANCE * target)) {
    return { status: 'not established', head_load_kn: target, head_displacement_m: null, unresolved: true };
  }
  return { status: 'established', ...found };
}

function compute(args) {
  const problem = crossCheck(args);
  if (problem) throw new RefusedInput(problem);
  const d = args.diameter_m;
  const ea = args.ea_kn;
  const free = args.free_length_m === undefined ? 0.0 : args.free_length_m;
  const perimeter = Math.PI * d;
  const counts = elementCounts(args);
  if (counts.reduce((sum, n) => sum + n, 0) > MAX_ELEMENTS) {
    throw new RefusedInput(`ea_kn: the pile is too compressible for its shaft springs: elements with lambda h <= ${MAX_LAMBDA_H} `
      + `would number more than ${MAX_ELEMENTS}. Check that EA is in kN (not MN), or shorten the pile`);
  }
  const segments = args.layers.flatMap((l, index) => {
    const n = counts[index];
    const tz = tzCurve(l, d);
    return Array.from({ length: n }, () => ({ thickness_m: l.thickness_m / n, perimeter_m: perimeter, tz }));
  });
  const tip = qzCurve(d, args.end_bearing_kpa * args.tip_area_m2);
  // Engine default: 40 tip displacements spaced logarithmically from 1e-3 to 1 times the last Q-z ordinate (0.1 D).
  const last = tip[tip.length - 1][0];
  const tips = Array.from({ length: 40 }, (_, i) => last * 10.0 ** (-3.0 + 3.0 * i / 39));
  const points = tips.map(z => march(segments, tip, ea, z, free));
  if (!points.every(p => Object.values(p).every(Number.isFinite))) {
    throw new RefusedInput('The load-displacement curve falls outside the numeric range of this screen');
  }
  const peak = Math.max(...points.map(p => p.head_load_kn));
  const result = { peak_head_load_kn: peak, element_count: segments.length, points };
  const warnings = [];
  if (args.head_load_kn !== undefined) {
    const { unresolved, ...at } = atLoad(points, peak, { segments, tip, ea, free }, args.head_load_kn);
    result.at_head_load = at;
    if (at.status !== 'established') {
      warnings.push(unresolved
        ? 'The bisection on the tip displacement did not reach this head load within 1e-9 of it in 200 steps: '
          + 'the tip displacement it needs is below what 200 halvings of the bracket resolve (a long, compressible pile). '
          + 'The head displacement at that load is not established.'
        : 'head_load_kn is above the peak traced head load. The head displacement at that load is not established.');
    }
  }
  if (points[points.length - 1].head_load_kn < peak) {
    warnings.push('The head load falls after the peak: the clay t-z springs soften to the residual ratio beyond 0.01 D.');
  }
  return {
    result,
    method: 'Load-transfer marching from the tip over t-z and Q-z springs (digitalmodel pile_load_displacement). '
      + 'For each tip displacement the tip carries Q(z); each element adds t(z_mid) π D h and shortens by the mean axial force h/EA. '
      + 'A free length shortens by P L_f / EA. Springs: clay t-z to tmax at 0.01 D, residual at 0.02 D; sand t-z to tmax at 2.54 mm; '
      + 'Q-z to q A at 0.1 D. Each layer is split into equal elements of at most 0.5 m and at most 0.1/λ, '
      + 'λ = sqrt(k π D / EA) on the initial t-z slope k; 40 tip displacements, '
      + 'log-spaced from 1e-4 D to 0.1 D. The head displacement at a load is bisected on the rising branch '
      + 'and is established only where the bisected head load matches the load asked for.',
    references: [
      'API RP 2GEO Sec. 8.4, assumed and not checked here (t-z and Q-z curve ordinates, as held by digitalmodel pile_load_transfer)',
      'digitalmodel geotechnical.pile_load_displacement (load-transfer marching; closed-form linear-spring comparator in its tests)',
    ],
    citations: [{
      code_id: 'api-rp-2geo', publisher: 'API', revision: null, section: '8.4',
      note: 'Section number as cited by digitalmodel, assumed and not checked here. The cross-reference to API RP 2A-WSD 21st edition, Sec. 6.7.2 and 6.7.3, is also assumed and not checked. The published edition was not checked here.',
    }],
    assumptions: [
      'tmax of each layer and the unit end bearing q are inputs: the static capacity method that gives them is not part of this tool.',
      'The pile has one EA over its length, including the free length, which has no soil resistance.',
      'Compression and downward displacement are positive.',
    ],
    validity_range: [
      'Static axial compression of a single pile. Cyclic degradation, residual driving stress, group effects and tension are not covered.',
      'The result is a screen and approves no design. Pile settlement acceptance is not established by this tool.',
      `Embedded length up to ${MAX_EMBEDDED_M} m in up to 40 layers.`,
    ],
    warnings,
  };
}

const EXAMPLE_LAYERS = [
  { thickness_m: 5, soil_type: 'clay', tmax_kpa: 15, residual_ratio: 0.8 },
  { thickness_m: 10, soil_type: 'clay', tmax_kpa: 35, residual_ratio: 0.8 },
  { thickness_m: 10, soil_type: 'sand', tmax_kpa: 60 },
];

module.exports = {
  name: 'pile_axial_load_displacement',
  title: 'Pile axial load-displacement (t-z, Q-z)',
  description: 'API RP 2GEO §8.4 t-z, Q-z (assumed). Settlement, axial compression. Layers from mudline. Static.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: [
    'digitalmodel.geotechnical.pile_load_displacement.load_displacement_curve',
    'digitalmodel.geotechnical.pile_load_displacement.head_displacement_at_load',
    'digitalmodel.geotechnical.pile_load_transfer.tz_curve',
    'digitalmodel.geotechnical.pile_load_transfer.qz_curve',
  ],
  source: 'mcp-server/tools/pile-axial-load-displacement.js',
  links: {},
  editionBasis: EDITION_NOT_ESTABLISHED,
  example: {
    ea_kn: 1.5e7,
    diameter_m: 1.2,
    tip_area_m2: 1.131,
    end_bearing_kpa: 3000,
    layers: EXAMPLE_LAYERS,
    head_load_kn: 5000,
  },
  catalog: {
    label: {
      text: 'pile load-displacement',
      intro: 'trace the axial load-displacement curve of a pile',
    },
    page: {
      summary:
        'Head load against head displacement of a single pile in static axial compression, from the digitalmodel t-z and Q-z '
        + 'springs (API RP 2GEO Sec. 8.4 assumed, not checked) on each layer and the pile EA, with the head displacement at a given load. The caller gives the peak '
        + 'unit shaft friction of each layer and the unit end bearing. Cyclic loading, tension and groups are not covered.',
      basis: 't-z and Q-z curves as implemented by digitalmodel; the API RP 2GEO Section 8.4 locator is assumed, not checked',
      example:
        'A pile of 1.2 m diameter with an axial stiffness EA of 15,000,000 kN has 5 m of clay with a peak unit shaft friction '
        + 'of 15 kPa over 10 m of clay at 35 kPa, both with a residual ratio of 0.8, over 10 m of sand at 60 kPa. The unit end '
        + 'bearing is 3,000 kPa on 1.131 m². Trace the load-displacement curve and give the head settlement at 5,000 kN.',
    },
  },
};
