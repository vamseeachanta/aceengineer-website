'use strict';

// Port of worldenergydata.field_development.layout_optimization (optimize_layout, naive_layout, improvement_vs_naive),
// with the same order of arithmetic: farthest-point seeding, assignment of each well to its nearest manifold, and
// geometric-median updates of the manifolds and a free host, at the engine's 50-iteration cap. math.fsum is reproduced
// by numeric.fsum and the engine's float sum() by pySum, the compensated sum of Python 3.12.
const { RefusedInput } = require('./common');
const { fsum, pyRound } = require('../numeric');

const MAX_ITERATIONS = 50; // optimize_layout default
const COORD = 1e6; // km, a bound on the plane only

/** Python 3.12 sum() of floats (Neumaier compensated sum, as in CPython's builtin_sum). */
function pySum(values) {
  let s = 0;
  let c = 0;
  for (const x of values) {
    const t = s + x;
    if (Math.abs(s) >= Math.abs(x)) c += (s - t) + x;
    else c += (x - t) + s;
    s = t;
  }
  return c && Number.isFinite(c) ? s + c : s;
}

// Low part of a scaled component's square. Dekker splitting recovers what x*x rounded away.
function squareError(x, square) {
  const split = (2 ** 27 + 1) * x;
  const hi = split - (split - x);
  const lo = x - hi;
  return (hi * hi - square + 2 * hi * lo) + lo * lo;
}

const exponentBits = new DataView(new ArrayBuffer(8));

// Two finite components from validated coordinates or sums of unit vectors. A last-bit
// difference can break a tie, so use CPython 3.12's vector_norm throughout the search.
// https://github.com/python/cpython/blob/v3.12.3/Modules/mathmodule.c#L2461-L2510
function pyHypot(x, y) {
  const max = Math.max(Math.abs(x), Math.abs(y));
  if (x === 0 || y === 0) return max;
  const minNormal = 2 ** -1022;
  if (max < minNormal) return minNormal * pyHypot(x / minNormal, y / minNormal);

  // Scale by an exact power of two so the larger magnitude lies in [0.5, 1).
  exponentBits.setFloat64(0, max);
  const exponent = (exponentBits.getUint16(0) >> 4) - 1023;
  const scale = 2 ** (-exponent - 1);
  x *= scale;
  y *= scale;
  const xx = x * x;
  const yy = y * y;
  // Starting at one keeps the running sum at least as large as either square.
  const first = 1 + xx;
  const sum = first + yy;
  const products = squareError(x, xx) + squareError(y, yy);
  const additions = (1 - first + xx) + (first - sum + yy);
  const h = Math.sqrt(sum - 1 + (products + additions));

  // Correct the root by (x² + y² - h²) / (2h), retaining the rounding errors.
  const hh = h * h;
  const remainder = sum - hh;
  const error = (products - squareError(h, hh)) + (additions + (sum - remainder - hh));
  return (h + (remainder - 1 + error) / (2 * h)) / scale;
}

// Both points are finite [x, y] pairs in km on the input plane.
const dist = (a, b) => pyHypot(a[0] - b[0], a[1] - b[1]);
const centroid = pts => [pySum(pts.map(p => p[0])) / pts.length, pySum(pts.map(p => p[1])) / pts.length];
const nextUp = x => {
  if (x === Infinity) return x;
  const buf = new DataView(new ArrayBuffer(8));
  buf.setFloat64(0, x);
  if (x === 0) return Number.MIN_VALUE;
  const bits = buf.getBigUint64(0);
  buf.setBigUint64(0, x > 0 ? bits + 1n : bits - 1n);
  return buf.getFloat64(0);
};
const key = p => `${p[0]},${p[1]}`;

// A nonempty list of finite [x, y] pairs in km, including any repeated connections.
function geometricMedian(input) {
  let points = input.map(p => [p[0], p[1]]);
  if (points.length <= 2) return centroid(points);
  const xs = points.map(p => p[0]);
  const ys = points.map(p => p[1]);
  let left = Math.min(...xs);
  let right = Math.max(...xs);
  let bottom = Math.min(...ys);
  let top = Math.max(...ys);
  const swap = top - bottom > right - left;
  if (swap) {
    points = points.map(([x, y]) => [y, x]);
    [left, right, bottom, top] = [bottom, top, left, right];
  }
  const out = (x, y) => (swap ? [y, x] : [x, y]);
  // Counter keeps first-seen order, as the engine iterates counts.items().
  const counts = new Map();
  for (const p of points) {
    const k = key(p);
    const e = counts.get(k);
    if (e) e.count += 1; else counts.set(k, { p, count: 1 });
  }
  const countAt = (x, y) => { const e = counts.get(key([x, y])); return e ? e.count : 0; };
  for (const { p: [x, y], count } of counts.values()) {
    const us = [];
    const vs = [];
    for (const [px, py] of points) {
      const dx = px - x;
      const dy = py - y;
      const d = pyHypot(dx, dy);
      if (d) { us.push(dx / d); vs.push(dy / d); }
    }
    if (pyHypot(fsum(us), fsum(vs)) <= nextUp(count)) return out(x, y);
  }
  for (;;) {
    const x = left / 2 + right / 2;
    let low = bottom;
    let high = top;
    let y;
    for (;;) {
      y = low / 2 + high / 2;
      const terms = [];
      for (const [px, py] of points) if (py !== y) terms.push((y - py) / pyHypot(x - px, y - py));
      const slope = fsum(terms);
      if (y === low || y === high || Math.abs(slope) <= countAt(x, y)) break;
      if (slope < 0) low = y; else high = y;
    }
    const terms = [];
    for (const [px, py] of points) {
      if (px === x) continue;
      const d = pyHypot(x - px, y - py);
      const u = (x - px) / d;
      const v = (y - py) / d;
      if (Math.abs(u) > Math.abs(v)) {
        const sign = u < 0 || Object.is(u, -0) ? -1 : 1;
        terms.push(sign, -sign * v * v / (1 + Math.abs(u)));
      } else terms.push(u);
    }
    const slope = fsum(terms);
    if (x === left || x === right || slope === 0) return out(x, y);
    if (slope < 0) left = x; else right = x;
  }
}

// Python compares (number, id) tuples; ids compare by code point, as Python str does.
const cmpId = (a, b) => {
  const ca = Array.from(a);
  const cb = Array.from(b);
  for (let i = 0; i < Math.min(ca.length, cb.length); i += 1) {
    const d = ca[i].codePointAt(0) - cb[i].codePointAt(0);
    if (d) return d;
  }
  return ca.length - cb.length;
};

function seedCentroids(wells, k) {
  const g = centroid(wells.map(w => [w.x, w.y]));
  let first = wells[0];
  let best = dist([first.x, first.y], g);
  for (const w of wells.slice(1)) {
    const d = dist([w.x, w.y], g);
    if (d < best || (d === best && cmpId(w.id, first.id) < 0)) { first = w; best = d; }
  }
  const seeds = [[first.x, first.y]];
  while (seeds.length < k) {
    let next = null;
    let far = -Infinity;
    for (const w of wells) {
      const d = Math.min(...seeds.map(s => dist([w.x, w.y], s)));
      if (next === null || d > far || (d === far && cmpId(w.id, next.id) > 0)) { next = w; far = d; }
    }
    seeds.push([next.x, next.y]);
  }
  return seeds;
}

function optimizeLayout(wells, nManifolds, host) {
  const k = Math.min(nManifolds, wells.length);
  const mids = Array.from({ length: k }, (_, i) => `mf-${i + 1}`);
  const centers = seedCentroids(wells, k);
  let hostPos = host;
  let assignment = null;
  for (let it = 0; it < MAX_ITERATIONS; it += 1) {
    const next = wells.map(w => {
      let c = 0;
      let d = dist([w.x, w.y], centers[0]);
      for (let j = 1; j < k; j += 1) {
        const dj = dist([w.x, w.y], centers[j]);
        if (dj < d) { c = j; d = dj; }
      }
      return c;
    });
    const previous = centers.map(p => p.slice());
    for (let c = 0; c < k; c += 1) {
      const members = wells.filter((_, i) => next[i] === c).map(w => [w.x, w.y]);
      if (!members.length) continue;
      if (hostPos !== null && (host !== null || k > 1) && members.length > 1) members.push(hostPos);
      centers[c] = geometricMedian(members);
    }
    if (host === null) hostPos = geometricMedian(centers);
    const same = assignment !== null && next.every((c, i) => c === assignment[i]);
    if (same && previous.every((p, i) => dist(p, centers[i]) < 1e-9)) break;
    assignment = next;
  }
  const jumpers = pySum(wells.map((w, i) => dist([w.x, w.y], centers[assignment[i]])));
  const flowlines = pySum(centers.map(p => dist(p, hostPos)));
  return { mids, centers, assignment, host: hostPos, total: pyRound(jumpers + flowlines, 6), k };
}

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['wells'],
  properties: {
    wells: {
      type: 'array', minItems: 1, maxItems: 200,
      description: 'Well positions on one flat plane [km]',
      items: {
        type: 'object', additionalProperties: false, required: ['id', 'x_km', 'y_km'],
        properties: {
          id: { type: 'string', minLength: 1, maxLength: 40, description: 'Well name' },
          x_km: { type: 'number', minimum: -COORD, maximum: COORD, description: '[km]' },
          y_km: { type: 'number', minimum: -COORD, maximum: COORD, description: '[km]' },
        },
      },
    },
    n_manifolds: { type: 'integer', minimum: 1, maximum: 50, default: 1, description: 'Manifolds to place [count]' },
    host: {
      type: 'object', additionalProperties: false, required: ['x_km', 'y_km'],
      description: 'Fixed host position; leave out to place the host [km]',
      properties: {
        x_km: { type: 'number', minimum: -COORD, maximum: COORD, description: '[km]' },
        y_km: { type: 'number', minimum: -COORD, maximum: COORD, description: '[km]' },
      },
    },
  },
};

function crossCheck(a) {
  const seen = new Set();
  for (const w of a.wells) {
    if (!w.id.trim()) return 'wells: each id must contain text';
    if (seen.has(w.id)) return `wells: duplicate well id ${JSON.stringify(w.id)}; give each well its own id`;
    seen.add(w.id);
  }
  return null;
}

// The server applies inputSchema and crossCheck first. Accept 1–200 wells with distinct
// nonblank IDs (1–40 characters), an optional integer count of 1–50 and an optional host.
// Every point has finite x_km and y_km within ±1,000,000 km.
function compute(a) {
  const wells = a.wells.map(w => ({ id: w.id, x: w.x_km, y: w.y_km }));
  const requested = a.n_manifolds ?? 1;
  const host = a.host ? [a.host.x_km, a.host.y_km] : null;
  const opt = optimizeLayout(wells, requested, host);
  const simple = optimizeLayout(wells, 1, host);
  const reduction = simple.total === 0 ? 0 : pyRound((simple.total - opt.total) / simple.total, 6);
  const result = {
    manifolds: opt.mids.map((id, i) => ({ id, x_km: opt.centers[i][0], y_km: opt.centers[i][1] })),
    assignment: wells.map((w, i) => ({ well_id: w.id, manifold_id: opt.mids[opt.assignment[i]] })),
    host: { x_km: opt.host[0], y_km: opt.host[1] },
    n_manifolds: opt.k,
    total_length_km: opt.total,
    simple_layout_length_km: simple.total,
    reduction_vs_simple_fraction: reduction,
  };
  const numbers = [opt.total, simple.total, reduction, ...opt.centers.flat(), ...opt.host];
  if (!numbers.every(Number.isFinite)) throw new RefusedInput('The layout falls outside the numeric range of this tool');
  const warnings = [
    'Lengths are straight lines between points on a flat seabed. Route detours, seabed slope, obstacles, crossings, '
      + 'riser and tie-in lengths and spare slots are not included, so real flowline lengths are longer.',
  ];
  if (requested > wells.length) {
    warnings.push(`n_manifolds ${requested} is more than the ${wells.length} wells; ${wells.length} manifolds are placed.`);
  }
  if (reduction < 0) {
    warnings.push('The layout with more manifolds is longer than the one-manifold layout: the search is local and this '
      + 'result is not the shortest layout.');
  }
  const members = opt.mids.map((_, c) => opt.assignment.filter(m => m === c).length);
  if (members.some(n => n === 0)) warnings.push('At least one manifold has no well. Fewer manifolds would serve the same wells.');
  return {
    result,
    method: 'Wells are grouped around manifolds by a deterministic k-medians search: the first seed is the well nearest the '
      + 'centroid, each later seed the well farthest from its nearest seed. Ties use the lowest well ID for the first '
      + 'seed and the highest ID thereafter. Each well joins its nearest manifold, taking the first on a tie. A single '
      + 'well keeps its manifold at the well. Larger groups use the geometric median of their wells plus the host when '
      + 'fixed or shared by several manifolds. A free host moves to the geometric median of the manifolds. The search '
      + 'stops after 50 rounds or once assignments hold and each manifold moves less than 1e-9 km. '
      + 'Total length = Σ well-to-manifold jumpers + Σ manifold-to-host flowlines, straight '
      + 'lines in the plane, rounded to 1e-6 km. The simple layout is the same search with one manifold; the reduction '
      + 'is (simple - total) / simple.',
    references: [
      'worldenergydata field_development.layout_optimization (issue 579), after the approach of "A framework for '
        + 'early-stage automated layout design of subsea production system", Ocean Engineering (2024), '
        + 'https://doi.org/10.1016/j.oceaneng.2024.117175. The paper\'s equations are unconfirmed here.',
    ],
    assumptions: [
      'We assume Class 5 for concept screening. The tool estimates length only and provides no cost estimate or design.',
      'Coordinates are the user\'s, in km on one planar frame. The search is local: it finds a good layout, not '
        + 'always the shortest one.',
      'No per-manifold well limit, no spare slots and no daisy-chained manifolds.',
    ],
    validity_range: [
      'Flat seabed, straight lines; water depth, slope and routing are not modelled.',
      'Up to 200 wells and 50 manifolds in one call.',
    ],
    warnings,
  };
}

const EXAMPLE = {
  wells: [
    { id: 'W1', x_km: 0, y_km: 0 }, { id: 'W2', x_km: 1, y_km: 0 }, { id: 'W3', x_km: 0, y_km: 1 },
    { id: 'W4', x_km: 10, y_km: 0 }, { id: 'W5', x_km: 11, y_km: 0 }, { id: 'W6', x_km: 10, y_km: 1 },
  ],
  n_manifolds: 2,
  host: { x_km: 5, y_km: 5 },
};

module.exports = {
  name: 'subsea_layout_length',
  title: 'Manifold and host positions for the shortest straight flowlines',
  description: 'Places manifolds (and a free host) to shorten jumpers plus flowlines: positions, well assignment, total km and the one-manifold length for comparison. Straight lines on a flat seabed.',
  listDescription: 'Manifold and host positions; straight lines on a flat seabed; one-manifold length for comparison.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks: [],
  portedPackage: 'worldenergydata',
  portedFrom: [
    'worldenergydata.field_development.layout_optimization.optimize_layout',
    'worldenergydata.field_development.layout_optimization.naive_layout',
    'worldenergydata.field_development.layout_optimization.improvement_vs_naive',
  ],
  source: 'mcp-server/tools/subsea-layout-length.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The tool example worked by hand for the west manifold: at (0.5, 0.5) km the unit vectors to the wells '
        + '(0, 0), (1, 0), (0, 1) and the fixed host (5, 5) are (±1, ±1)/√2 and sum to zero, so it is their geometric median, '
        + 'with 3 × √0.5 km of jumpers and 4.5√2 km of flowline. One manifold with a free host on the wells of a right '
        + 'triangle with 1 km legs gives the Fermat-point total sqrt(2 + √3) = 1.931852 km. Parity with worldenergydata '
        + 'field_development.layout_optimization. No published worked example is pinned.',
    },
    known_limits: [
      'Straight lines on a flat seabed; real routes are longer.',
      'Local search: the layout is not always the shortest one.',
      'No cost: length only.',
    ],
  },
  catalog: {
    label: { text: 'subsea layout length', intro: 'place manifolds and a host for short straight flowlines' },
    page: {
      summary: 'Positions of manifolds and, when it is not fixed, the host that shorten the total straight length of '
        + 'well-to-manifold jumpers and manifold-to-host flowlines, with the assignment of each well, the total length '
        + 'and the length of the one-manifold layout for comparison. Straight lines on a flat seabed: a screen only.',
      basis: 'Deterministic k-medians search with geometric medians, as implemented by worldenergydata',
      example: 'Six wells lie in two groups of three, at (0, 0), (1, 0) and (0, 1) km and at (10, 0), (11, 0) and '
        + '(10, 1) km, with the host fixed at (5, 5) km. Where do two manifolds go, and how long are the lines in '
        + 'total against one manifold?',
    },
  },
};
