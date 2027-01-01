'use strict';

// Axial load-displacement curve of a single pile in compression from t-z and Q-z springs.
// Port of digitalmodel.geotechnical.pile_load_displacement.load_displacement_curve and
// head_displacement_at_load, with the springs of digitalmodel.geotechnical.pile_load_transfer
// (tz_curve, qz_curve, mobilised). Engine issue: vamseeachanta/digitalmodel#7316.
const { validate } = require('../validate');
const { RefusedInput, EDITION_NOT_ESTABLISHED } = require('./common');

// digitalmodel pile_load_transfer uses a legacy linear sand spring. For clay t-z and tip Q-z only,
// the API RP 2GEO Sec. 8.4 attribution is assumed, not checked against the published curves.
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
    tmax_kpa: { type: 'number', minimum: 0.1, maximum: 500, title: '[kPa]', description: 'Peak shaft friction [kPa]' },
    residual_ratio: { type: 'number', minimum: 0.7, maximum: 0.9, title: '[-]', description: 't_res/tmax [-]' },
  },
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['ea_kn', 'diameter_m', 'tip_area_m2', 'end_bearing_kpa', 'layers'],
  properties: {
    ea_kn: { type: 'number', minimum: 1e4, maximum: 1e9, title: '[kN]', description: 'EA [kN]' },
    diameter_m: { type: 'number', minimum: 0.1, maximum: 5, description: '[m]' },
    tip_area_m2: { type: 'number', minimum: 0.001, maximum: 20, description: '[m2]' },
    end_bearing_kpa: { type: 'number', minimum: 1, maximum: 20000, description: 'q [kPa]' },
    layers: { type: 'array', minItems: 1, maxItems: 40, items: layer },
    free_length_m: { type: 'number', minimum: 0, maximum: 500, description: 'Default 0 [m]' },
    head_load_kn: { type: 'number', minimum: 1, maximum: 1e6, description: '[kN]' },
  },
};

// Accepts only inputSchema objects with finite, bounded numbers. The server first reads plain-number text
// ("1e5") as the number (coerce.js, #925); a direct call refuses it. Booleans, null, NaN, dates, times and
// other text are refused on both paths.
// Clay requires a residual ratio, sand excludes it, and the embedded length is at most 150 m.
function crossCheck(args) {
  const invalid = validate(inputSchema, args);
  if (invalid) return invalid;
  for (const [i, l] of args.layers.entries()) {
    if (l.soil_type === 'clay' && l.residual_ratio === undefined) {
      return `layers[${i}].residual_ratio: clay needs t_res/tmax, 0.70 to 0.90. The digitalmodel clay curve (API RP 2GEO Sec. 8.4 assumed, not checked) requires a value in this range`;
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
// Only called with a pile validated by crossCheck.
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

// Keep the 40 reported points. Between spring knots the entire march is linear
// in tip displacement, so every local peak is at a knot. Carry those knots up
// the pile in tip order, including multiple peaks between the same two samples.
function refinePeaks(points, run, segments, tip, ea) {
  if (segments.every(s => s.tz.length === 2)) return points; // sand only
  // Columns of the curve: tip displacement, x-coordinate input z and force. Typed arrays and index loops keep
  // a 2,991-element clay pile (17,952 knot points) near 2 s, from about 12 s; the arithmetic is unchanged.
  let n = tip.length;
  let tipZ = Float64Array.from(tip, ([z]) => z);
  let zs = Float64Array.from(tip, ([z]) => z);
  let fs = Float64Array.from(tip, ([, force]) => force);
  // Two sets of columns, swapped per element and doubled only when the next curve outgrows them.
  let nextTip = new Float64Array(4 * n);
  let nextZ = new Float64Array(4 * n);
  let nextF = new Float64Array(4 * n);
  let count = 0;
  const push = (t, z, force) => {
    if (count === nextTip.length) {
      const grow = a => { const b = new Float64Array(2 * a.length); b.set(a); return b; };
      nextTip = grow(nextTip);
      nextZ = grow(nextZ);
      nextF = grow(nextF);
    }
    nextTip[count] = t;
    nextZ[count] = z;
    nextF[count] = force;
    count += 1;
  };
  for (let s = segments.length - 1; s >= 0; s -= 1) {
    const { thickness_m: h, perimeter_m: p, tz } = segments[s];
    // x = z_bottom + P_bottom h/(2 EA) = z_mid - friction h/(4 EA).
    // In this coordinate each spring knot has a known x before the element step.
    const half = h / (2 * ea);
    const spring = tz.map(([z, t]) => [z - half * t * p * h / 2, t * p * h]);
    const m = spring.length;
    count = 0;
    const advance = (t, x, force) => {
      const top = force + mobilised(spring, x);
      push(t, x + half * top, top);
    };
    let prevX = 0;
    for (let j = 0; j < n; j += 1) {
      const x = zs[j] + half * fs[j];
      if (j > 0) {
        // Softening can reverse the local displacement along a tip interval: then walk the knots downwards.
        // Comparisons, not Math.min and Math.max: a global lookup per point is slow inside a Jest sandbox.
        const down = x < prevX;
        const lo = down ? x : prevX;
        const hi = down ? prevX : x;
        for (let q = 0; q < m; q += 1) {
          const k = spring[down ? m - 1 - q : q][0];
          if (k <= lo || k >= hi) continue;
          const f = (k - prevX) / (x - prevX);
          advance(tipZ[j - 1] + f * (tipZ[j] - tipZ[j - 1]), k, fs[j - 1] + f * (fs[j] - fs[j - 1]));
        }
      }
      advance(tipZ[j], x, fs[j]);
      prevX = x;
    }
    [tipZ, nextTip] = [nextTip, tipZ];
    [zs, nextZ] = [nextZ, zs];
    [fs, nextF] = [nextF, fs];
    n = count;
  }
  // Evaluate peak loads with the same march used by the reported curve and bisection.
  const trace = [...points];
  for (let i = 1; i < n - 1; i += 1) {
    if (fs[i] >= fs[i - 1] && fs[i] > fs[i + 1]) {
      trace.push(run(tipZ[i]));
    }
  }
  return trace.sort((a, b) => a.tip_displacement_m - b.tip_displacement_m);
}

// pile_load_displacement.head_displacement_at_load: bisection on the rising branch.
// trace is the finite, tip-sorted output of refinePeaks, peak its maximum head load and run the
// same march for nonnegative tip displacements. target is a validated head_load_kn (1 to 1e6 kN).
function atLoad(trace, peak, run, target) {
  if (target > peak) {
    return { status: 'not established', head_load_kn: target, head_displacement_m: null, unresolved: false };
  }
  let low = 0.0;
  let high = null;
  for (const point of trace) {
    if (point.head_load_kn >= target) {
      high = point.tip_displacement_m;
      break;
    }
    low = point.tip_displacement_m;
  }
  for (let i = 0; i < 200; i += 1) {
    const mid = 0.5 * (low + high);
    if (run(mid).head_load_kn < target) low = mid;
    else high = mid;
    // A long, compressible pile can carry the target with tip movement far below 1e-15 m.
    if (high - low <= 1e-13 * high) break;
  }
  const found = run(high);
  // Match digitalmodel's load check (#8160) even when the iteration limit ends the search.
  if (!(Math.abs(found.head_load_kn - target) <= LOAD_TOLERANCE * target)) {
    return { status: 'not established', head_load_kn: target, head_displacement_m: null, unresolved: true };
  }
  return { status: 'established', ...found };
}

// Accept the piles allowed by crossCheck that need at most MAX_ELEMENTS elements.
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
  const run = z => march(segments, tip, ea, z, free);
  const points = tips.map(run);
  if (!points.every(p => Object.values(p).every(Number.isFinite))) {
    throw new RefusedInput('The load-displacement curve falls outside the numeric range of this screen');
  }
  const trace = refinePeaks(points, run, segments, tip, ea);
  const peak = Math.max(...trace.map(p => p.head_load_kn));
  const result = { peak_head_load_kn: peak, element_count: segments.length, points };
  const warnings = [];
  if (args.head_load_kn !== undefined) {
    const { unresolved, ...at } = atLoad(trace, peak, run, args.head_load_kn);
    result.at_head_load = at;
    if (at.status !== 'established') {
      warnings.push(unresolved
        ? 'Bisection did not match the requested head load within a relative tolerance of 1e-9. '
          + 'A long, compressible pile can need a tip displacement below what 200 halvings of the bracket resolve. '
          + 'The head displacement at that load is not established.'
        : 'head_load_kn is above the peak traced head load. The head displacement at that load is not established.');
    }
  }
  if (trace.some((p, i) => i > 0 && p.head_load_kn < trace[i - 1].head_load_kn)) {
    warnings.push('The traced head load decreases as the clay t-z springs soften to the residual ratio beyond 0.01 D.');
  }
  return {
    result,
    method: 'Load-transfer marching from the tip over t-z and Q-z springs (digitalmodel pile_load_displacement). '
      + 'For each tip displacement the tip carries Q(z); each element adds t(z_mid) π D h and shortens by the mean axial force h/EA. '
      + 'A free length shortens by P L_f / EA. Springs: clay t-z to tmax at 0.01 D, residual at 0.02 D; legacy linear sand t-z to tmax at 2.54 mm, then constant; '
      + 'Q-z to q A at 0.1 D. Each layer uses equal elements of at most 0.5 m and at most 0.1/λ, '
      + 'where λ = sqrt(k π D / EA) on the initial t-z slope k. The tool refines local peaks between 40 samples '
      + 'log-spaced from 1e-4 D to 0.1 D. Bisection on the first rising branch reaching the load must match '
      + 'the requested head load within 1e-9 relative error in at most 200 steps.',
    references: [
      'API RP 2GEO Sec. 8.4, assumed, not checked (clay t-z and tip Q-z only, as cited by digitalmodel)',
      'digitalmodel pile_load_transfer.tz_curve (legacy linear sand t-z to 2.54 mm, then constant)',
      'digitalmodel geotechnical.pile_load_displacement (load-transfer marching; closed-form linear-spring comparator in its tests)',
    ],
    citations: [{
      code_id: 'api-rp-2geo', publisher: 'API', revision: null, section: '8.4',
      note: 'Clay t-z and tip Q-z only. The section cited by digitalmodel is assumed, not checked. '
        + 'The cross-reference to API RP 2A-WSD 21st edition, Sec. 6.7.2 and 6.7.3 is also assumed, not checked. '
        + 'Sand uses the legacy linear spring in digitalmodel.',
    }],
    assumptions: [
      'tmax of each layer and the unit end bearing q are inputs: the static capacity method that gives them is not part of this tool.',
      'The pile has one EA over its length, including the free length, which has no soil resistance.',
      'Compression and downward displacement are positive.',
    ],
    validity_range: [
      'Static axial compression of a single pile. Cyclic degradation, residual driving stress, group effects and tension are not covered.',
      'The result is a screen and approves no design. Pile settlement acceptance is not established by this tool.',
      `Embedded length up to ${MAX_EMBEDDED_M} m in up to 40 layers and at most ${MAX_ELEMENTS} elements.`,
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
  listTitle: 'Settlement',
  listDescription: 'Static axial compression. Assumed 2GEO §8.4 t-z, Q-z (clay, tip). Legacy linear sand.',
  title: 'Pile axial load-displacement (t-z, Q-z)',
  description: 'Pile settlement in static axial compression. Clay t-z, tip Q-z (API RP 2GEO §8.4 assumed, not checked). '
    + 'Legacy linear sand t-z. Layers from mudline.',
  inputSchema,
  crossCheck,
  compute,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The hand check of the digitalmodel worked example in the golden cases (its #7316 test), '
        + 'worked again in this batch: D 1.5 m, 20 m of dense sand, EA 1.0e7 kN, head load 9241.7 kN. Tip z 0.00935 m = 0.00624 D; '
        + 'Qp = 8000 x 1.76715 = 14,137 kN; Q/Qp = 0.25 + 0.25 (0.00624 - 0.002) / 0.011 = 0.346, tip 4,895 kN; shaft sum of '
        + 'tmax x pi D x 1 m over the 20 layers = 4,346 kN, fully mobilised beyond 2.54 mm; head settlement 0.0249 m. '
        + 'The other golden values are digitalmodel geotechnical.pile_load_displacement (review basis of the golden case). '
        + 'No pile load test or published worked example is pinned.',
    },
    known_limits: [
      'Static axial compression of one pile: cyclic degradation, residual driving stress, group effects and tension are not covered.',
      'The clay t-z and tip Q-z curves cite API RP 2GEO Sec. 8.4 as assumed, not checked; sand uses the legacy linear spring to 2.54 mm.',
      'tmax of each layer and the unit end bearing are inputs; the static capacity method that gives them is outside the tool.',
      'One EA over the whole length; settlement acceptance is not established by the tool.',
    ],
  },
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
        'Head load and settlement of a single pile in static axial compression. The tool uses the pile EA, '
        + 'clay or legacy linear sand t-z springs along the shaft and a Q-z spring at the tip. The caller gives '
        + 'the peak unit shaft friction of each layer and the unit end bearing. Cyclic loading, tension and groups are not covered.',
      basis: 'digitalmodel legacy linear sand t-z to 2.54 mm, then constant. API RP 2GEO Section 8.4 assumed, not checked, for clay t-z and tip Q-z only',
      example:
        'A pile of 1.2 m diameter with an axial stiffness EA of 15,000,000 kN has 5 m of clay with a peak unit shaft friction '
        + 'of 15 kPa over 10 m of clay at 35 kPa, both with a residual ratio of 0.8, over 10 m of sand at 60 kPa. The unit end '
        + 'bearing is 3,000 kPa on 1.131 m². Trace the load-displacement curve and give the head settlement at 5,000 kN.',
    },
  },
};
