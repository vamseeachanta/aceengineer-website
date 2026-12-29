'use strict';

// Semisubmersible stability from geometry, intact and with one compartment flooded.
// Port of digitalmodel.naval_architecture.semisub_stability.semisub_stability (digitalmodel #5468),
// which solves the flooded case with compartment_flooding.damaged_stability. The hull is made of
// boxes, so the waterplane cut of each box is done exactly here (a convex box clipped by a plane)
// with the same solver steps and tolerances as the Python engine.

const { RefusedInput } = require('./common');
const { fsum, ulp } = require('../numeric');

const RHO = 1.025; // sea water, t/m3 (heeled_hydrostatics.RHO_SEAWATER_T_M3)
const SWEEP_LIMITS_DEG = [30, 20, 15, 10, 6, 3];
const SMALL_ANGLE_NOTE_FRACTION = 0.05;
const VOLUME_TOL_REL = 1e-11;
const MAX_VOLUME_ITER = 80;
const LEVER_TOL_REL = 1e-10;
const MAX_TRIM_ITER = 60;
const MAX_TRIM_STEP_RAD = 0.15;
const ROOT_TOL_DEG = 1e-6;

const fraction = { type: 'number', exclusiveMinimum: 0, maximum: 1, description: '[dimensionless]' };
// One box schema for tanks and compartments keeps the tool list short; a field of the other kind is refused in crossCheck.
// box_m is x0, x1, y0, y1, z0, z1: x forward, y to port from the centre of the column pattern, z up from the keel.
const box = {
  type: 'object', required: ['box_m'],
  properties: {
    box_m: { type: 'array', minItems: 6, maxItems: 6, description: 'x0 x1 y0 y1 z0 z1 [m]', items: { type: 'number' } },
    usable_fraction: fraction, permeability: fraction,
  },
};
// Bounds that crossCheck enforces (positive sizes, a box inside the hull) are left out of the schema to keep the tool list short.
const sizes = (n, text) => ({ type: 'array', minItems: n, maxItems: n, description: text, items: { type: 'number' } });
const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['pontoon', 'columns_m', 'pontoon_m', 'draft_m', 'weight_t', 'kg_m'],
  properties: {
    pontoon: { enum: ['ring', 'twin'] },
    columns_m: sizes(5, 'length, width, x and y spacing, top [m]'),
    pontoon_m: sizes(2, 'width, height [m]'),
    draft_m: { type: 'number', description: '[m]' },
    weight_t: { type: 'number', minimum: 100, maximum: 500000, description: '[t]' },
    kg_m: { type: 'number', description: '[m]' },
    lcg_m: { type: 'number', description: '[m]' },
    tanks: { type: 'array', items: box },
    compartments: { type: 'array', items: box },
  },
};

/** The named dimensions of the Python engine (semisub_stability.SemiInput) from the grouped inputs. */
function dims(args) {
  const [lc, bc, sl, st, top] = args.columns_m;
  const [wp, hp] = args.pontoon_m;
  return {
    pontoon: args.pontoon, column_length_m: lc, column_width_m: bc, column_spacing_long_m: sl, column_spacing_trans_m: st,
    column_top_m: top, pontoon_width_m: wp, pontoon_height_m: hp, draft_m: args.draft_m, weight_t: args.weight_t,
    kg_m: args.kg_m, lcg_m: args.lcg_m ?? 0,
  };
}

// -- geometry ---------------------------------------------------------------------------------

function boxes(a) {
  const lc = a.column_length_m, bc = a.column_width_m, sl = a.column_spacing_long_m, st = a.column_spacing_trans_m;
  const wp = a.pontoon_width_m, hp = a.pontoon_height_m, top = a.column_top_m;
  const xEnd = 0.5 * sl + 0.5 * lc;
  const out = [];
  for (const ys of [-0.5 * st, 0.5 * st]) out.push([[-xEnd, xEnd], [ys - 0.5 * wp, ys + 0.5 * wp], [0, hp]]);
  if (a.pontoon === 'ring') {
    const yIn = 0.5 * st - 0.5 * wp;
    for (const xs of [-0.5 * sl, 0.5 * sl]) out.push([[xs - 0.5 * wp, xs + 0.5 * wp], [-yIn, yIn], [0, hp]]);
  }
  for (const xs of [-0.5 * sl, 0.5 * sl]) {
    for (const ys of [-0.5 * st, 0.5 * st]) out.push([[xs - 0.5 * lc, xs + 0.5 * lc], [ys - 0.5 * bc, ys + 0.5 * bc], [hp, top]]);
  }
  return out;
}

const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
const add = (u, v) => [u[0] + v[0], u[1] + v[1], u[2] + v[2]];
const scale = (u, s) => [u[0] * s, u[1] * s, u[2] * s];
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const unit = u => scale(u, 1 / Math.hypot(...u));
const planeNormal = (phi, theta) => [-Math.sin(theta), Math.sin(phi) * Math.cos(theta), Math.cos(phi) * Math.cos(theta)];
const horizontalX = n => unit(sub([1, 0, 0], scale(n, n[0])));

/** Faces of a box, each counter-clockwise seen from outside. */
function boxFaces([[x0, x1], [y0, y1], [z0, z1]]) {
  const p = (x, y, z) => [x, y, z];
  return [
    [p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), p(x1, y0, z0)], // bottom, -z
    [p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1)], // top, +z
    [p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1)], // -y
    [p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0)], // +y
    [p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0)], // -x
    [p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1)], // +x
  ];
}

/** Polygon clipped to n.x <= d (Sutherland-Hodgman); also returns the points on the plane. */
function clipPolygon(poly, n, d) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const fa = dot(n, a) - d, fb = dot(n, b) - d;
    if (fa <= 0) out.push(a);
    if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) out.push(add(a, scale(sub(b, a), fa / (fa - fb))));
  }
  return out;
}

/** Part of a box below the plane n.x = d: volume, centroid and the cap polygon integrals. */
function boxBelow(box, n, d) {
  const corners = boxFaces(box).flat();
  const heights = corners.map(c => dot(n, c) - d);
  if (Math.min(...heights) >= 0) return { state: 'dry', volume: 0, moment: [0, 0, 0], cap: null };
  const [[x0, x1], [y0, y1], [z0, z1]] = box;
  const fullVolume = (x1 - x0) * (y1 - y0) * (z1 - z0);
  if (Math.max(...heights) <= 0) {
    const c = [0.5 * (x0 + x1), 0.5 * (y0 + y1), 0.5 * (z0 + z1)];
    return { state: 'submerged', volume: fullVolume, moment: scale(c, fullVolume), cap: null };
  }
  const faces = boxFaces(box).map(f => clipPolygon(f, n, d)).filter(f => f.length >= 3);
  // Cap: the plane section, ordered counter-clockwise seen from +n.
  const ex = horizontalX(n), ev = cross(n, ex);
  const pts = [];
  for (const f of boxFaces(box)) {
    for (let i = 0; i < 4; i++) {
      const a = f[i], b = f[(i + 1) % 4];
      const fa = dot(n, a) - d, fb = dot(n, b) - d;
      if (fa === 0) pts.push(a);
      else if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) pts.push(add(a, scale(sub(b, a), fa / (fa - fb))));
    }
  }
  const mean = scale(pts.reduce(add, [0, 0, 0]), 1 / pts.length);
  const uv = pts.map(p => [dot(sub(p, mean), ex), dot(sub(p, mean), ev), p]);
  uv.sort((p, q) => Math.atan2(p[1], p[0]) - Math.atan2(q[1], q[0]));
  const cap = [];
  for (const q of uv) {
    if (!cap.length || Math.hypot(q[0] - cap[cap.length - 1][0], q[1] - cap[cap.length - 1][1]) > 1e-12) cap.push(q);
  }
  if (cap.length > 1 && Math.hypot(cap[0][0] - cap[cap.length - 1][0], cap[0][1] - cap[cap.length - 1][1]) <= 1e-12) cap.pop();
  faces.push(cap.map(q => q[2]));
  // Volume and moment by tetrahedra from the box centre.
  const o = [0.5 * (x0 + x1), 0.5 * (y0 + y1), 0.5 * (z0 + z1)];
  let volume = 0, moment = [0, 0, 0];
  for (const f of faces) {
    for (let i = 1; i + 1 < f.length; i++) {
      const a = sub(f[0], o), b = sub(f[i], o), c = sub(f[i + 1], o);
      const v = dot(a, cross(b, c)) / 6;
      volume += v;
      moment = add(moment, scale(add(add(add(f[0], f[i]), f[i + 1]), o), v / 4));
    }
  }
  return { state: 'cut', volume, moment, cap: capIntegrals(cap.map(q => q[2]), ex, ev) };
}

/** Area, area-weighted centroid and second moments of a planar polygon in (ex, ev) about the origin. */
function capIntegrals(poly, ex, ev) {
  let area = 0, su = 0, sv = 0, suu = 0, svv = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ua = dot(a, ex), va = dot(a, ev), ub = dot(b, ex), vb = dot(b, ev);
    const s = 0.5 * (ua * vb - ub * va);
    area += s;
    su += s * (ua + ub) / 3;
    sv += s * (va + vb) / 3;
    suu += s * (ua * ua + ub * ub + ua * ub) / 6;
    svv += s * (va * va + vb * vb + va * vb) / 6;
  }
  // The polygon lies in the plane; its offset along n is common to every cap of one cut.
  return { area, su, sv, suu, svv, point: poly[0] };
}

// -- equilibrium (compartment_flooding.float_damaged) ------------------------------------------

function netCut(hull, comps, n, d) {
  let volume = 0, moment = [0, 0, 0], area = 0, su = 0, sv = 0, suu = 0, svv = 0, anyCap = false, onPlane = null;
  let hullCut = false;
  const addCap = (cap, s) => {
    area += s * cap.area; su += s * cap.su; sv += s * cap.sv; suu += s * cap.suu; svv += s * cap.svv;
    onPlane = onPlane || cap.point;
  };
  for (const box of hull) {
    const c = boxBelow(box, n, d);
    volume += c.volume; moment = add(moment, c.moment);
    if (c.cap) { addCap(c.cap, 1); hullCut = true; anyCap = true; }
  }
  const flooded = [];
  for (const comp of comps) {
    const c = boxBelow(comp.box, n, d);
    flooded.push([comp.name, comp.permeability * c.volume]);
    volume -= comp.permeability * c.volume;
    moment = sub(moment, scale(c.moment, comp.permeability));
    if (c.cap) addCap(c.cap, -comp.permeability);
  }
  if (!(volume > 0)) throw new RefusedInput('the net buoyant volume is not positive: a compartment lies outside the hull');
  const centroid = scale(moment, 1 / volume);
  if (!anyCap) return { volume, centroid, hullCut, area: 0, iLong: 0, iTrans: 0, wpCentroid: null, flooded };
  const ex = horizontalX(n), ev = cross(n, ex);
  const uf = su / area, vf = sv / area;
  const wpCentroid = add(add(scale(n, dot(n, onPlane)), scale(ex, uf)), scale(ev, vf));
  return { volume, centroid, hullCut, area, iLong: suu - area * uf * uf, iTrans: svv - area * vf * vf, wpCentroid, flooded };
}

function hullExtent(hull, n) {
  let lo = Infinity, hi = -Infinity;
  for (const box of hull) for (const f of boxFaces(box)) for (const c of f) { lo = Math.min(lo, dot(n, c)); hi = Math.max(hi, dot(n, c)); }
  return [lo, hi];
}

function scaleDiag(hull) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const box of hull) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], box[k][0]); hi[k] = Math.max(hi[k], box[k][1]); }
  return Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
}

function solveOffset(hull, comps, n, target, guess, diag) {
  let [lo, hi] = hullExtent(hull, n);
  let d = guess === null || !(lo < guess && guess < hi) ? 0.5 * (lo + hi) : guess;
  const tol = VOLUME_TOL_REL * target;
  for (let i = 0; i < MAX_VOLUME_ITER; i++) {
    const cut = netCut(hull, comps, n, d);
    const f = cut.volume - target;
    if (cut.hullCut && Math.abs(f) <= tol) return [d, cut];
    if (f < 0) lo = d; else hi = d;
    const dNew = cut.area > 0 ? d - f / cut.area : null;
    d = dNew !== null && lo < dNew && dNew < hi ? dNew : 0.5 * (lo + hi);
    if (hi - lo <= 1e-15 * diag) break;
  }
  throw new RefusedInput('the waterplane for this displacement did not converge');
}

function floatDamaged(geo, comps, disp, heelDeg, g, start, freeTrim = true) {
  const phi = heelDeg * Math.PI / 180;
  const target = disp / RHO;
  const reserve = geo.volume - comps.reduce((s, c) => s + c.permeability * c.volume, 0);
  if (target >= reserve * (1 - 1e-9)) throw new RefusedInput('the displacement exceeds the damaged buoyant volume: the unit sinks');
  let theta = start ? start[0] : 0;
  let guess = start ? start[1] : null;
  const leverTol = LEVER_TOL_REL * geo.diag;
  let n, d, cut;
  let converged = !freeTrim;
  for (let it = 0; it < MAX_TRIM_ITER; it++) {
    n = planeNormal(phi, theta);
    [d, cut] = solveOffset(geo.hull, comps, n, target, guess, geo.diag);
    if (!freeTrim) break;
    const exh = horizontalX(n);
    const lever = dot(sub(cut.centroid, g), exh);
    if (Math.abs(lever) <= leverTol) { converged = true; break; }
    const slope = cut.iLong / cut.volume + dot(n, sub(cut.centroid, g));
    if (!(slope > 0)) throw new UnstableTrim(slope);
    theta += Math.max(-MAX_TRIM_STEP_RAD, Math.min(MAX_TRIM_STEP_RAD, -lever / slope));
    if (Math.abs(theta) >= 0.5 * Math.PI) throw new UnstableTrim(slope);
    guess = dot(planeNormal(phi, theta), cut.wpCentroid);
  }
  if (!converged) throw new UnstableTrim(NaN);
  const et = [0, -Math.cos(phi), Math.sin(phi)];
  const draftAt = x => (d - n[0] * x) / n[2];
  return {
    heelDeg, thetaDeg: theta * 180 / Math.PI, trimByStern: -geo.length * Math.tan(theta), volume: cut.volume,
    n, d, b: cut.centroid, kn: dot(cut.centroid, et), area: cut.area, iTrans: cut.iTrans, iLong: cut.iLong,
    draftMid: draftAt(geo.xAp + 0.5 * geo.length), flooded: cut.flooded, g,
    gz: kg => dot(cut.centroid, et) - kg * Math.sin(phi),
    gm: kg => cut.iTrans / cut.volume + dot(n, sub(cut.centroid, [g[0], 0, kg])),
  };
}

class UnstableTrim extends Error {
  constructor(slope) { super(`no stable free-trim damaged equilibrium (d(lever)/d(trim) = ${slope} m)`); this.slope = slope; }
}

function bracketRoot(fun, a, fa, b, fb) {
  let side = 0;
  for (let i = 0; i < 80; i++) {
    if (b - a <= ROOT_TOL_DEG) break;
    let x = (a * fb - b * fa) / (fb - fa);
    if (!(a < x && x < b)) x = 0.5 * (a + b);
    const fx = fun(x);
    if (fx < 0) { a = x; fa = fx; if (side === -1) fb *= 0.5; side = -1; } else { b = x; fb = fx; if (side === 1) fa *= 0.5; side = 1; }
  }
  return b;
}

/** compartment_flooding.damaged_stability for one compartment and the given heel magnitudes. */
function damagedStability(geo, comp, disp, g, kg, heels) {
  const upright = floatDamaged(geo, [comp], disp, 0, g, null);
  const tolGz = 1e-9 * geo.diag;
  const s = upright.kn > tolGz ? -1 : 1;
  const solve = (mag, start) => floatDamaged(geo, [comp], disp, s * mag, g, start);
  const startOf = p => [p.thetaDeg * Math.PI / 180, p.d];
  const positions = [upright];
  for (const h of heels.slice(1)) positions.push(solve(h, startOf(positions[positions.length - 1])));
  const gzOf = p => s * p.gz(kg);
  const gz = positions.map(gzOf);
  let eqHeel = null, eqPos = null;
  if (Math.abs(gz[0]) <= tolGz && gz[1] > 0) {
    eqHeel = 0; eqPos = upright;
  } else {
    for (let j = 0; j < heels.length - 1; j++) {
      if ((gz[j] < 0 && 0 <= gz[j + 1]) || (j === 0 && Math.abs(gz[0]) <= tolGz && gz[1] >= 0)) {
        const cache = new Map();
        const f = mag => { const p = solve(mag, startOf(positions[j])); cache.set(mag, p); return gzOf(p); };
        eqHeel = bracketRoot(f, heels[j], Math.min(gz[j], -tolGz), heels[j + 1], gz[j + 1]);
        eqPos = cache.get(eqHeel) || solve(eqHeel, startOf(positions[j]));
        break;
      }
    }
  }
  return { side: s, upright, positions, eqHeel, eqPos, gm: (eqPos || upright).gm(kg) };
}

/** compartment_flooding.added_weight_equilibrium_from_geometry, upright, free trim. */
function addedWeight(geo, comp, disp, g, kg) {
  let pos = floatDamaged(geo, [], disp, 0, g, null);
  let flood = null, w2 = disp, kg2 = kg;
  for (let it = 0; it < 200; it++) {
    const c = boxBelow(comp.box, pos.n, pos.d);
    flood = c.volume > 0 ? {
      w: RHO * comp.permeability * c.volume, c: scale(c.moment, 1 / c.volume),
      fsm: c.cap ? RHO * comp.permeability * capInertiaTrans(c.cap) : 0,
    } : null;
    const w = flood ? flood.w : 0;
    w2 = disp + w;
    kg2 = (disp * kg + (flood ? w * flood.c[2] : 0)) / w2;
    const x2 = (disp * g[0] + (flood ? w * flood.c[0] : 0)) / w2;
    const next = floatDamaged(geo, [], w2, 0, [x2, 0, kg2], [pos.thetaDeg * Math.PI / 180, pos.d]);
    const moved = Math.abs(next.d - pos.d) + geo.diag * Math.hypot(...sub(next.n, pos.n));
    pos = next;
    if (moved <= 1e-10) break;
  }
  const fsc = flood ? flood.fsm / w2 : 0;
  return { w2, kg2, flood, gm: pos.gm(kg2) - fsc };
}

function capInertiaTrans(cap) {
  const vf = cap.sv / cap.area;
  return cap.svv - cap.area * vf * vf;
}

// -- the screen (semisub_stability.semisub_stability) -----------------------------------------

function inside(inner, outer, eps = 1e-9) {
  return inner.every((r, k) => r[0] >= outer[k][0] - eps && r[1] <= outer[k][1] + eps);
}

function checkSpaces(a, hull) {
  for (const [kind, list] of [['tanks', a.tanks || []], ['compartments', a.compartments || []]]) {
    list.forEach((sp, i) => {
      const box = [sp.x_m, sp.y_m, sp.z_m];
      if (box.some(r => !(r[1] > r[0]))) {
        throw new RefusedInput(`${kind}.${i}.box_m must give x0 < x1, y0 < y1 and z0 < z1`);
      }
      if (!hull.some(h => inside(box, h))) {
        throw new RefusedInput(`${kind}.${i}.box_m does not fit the hull: give a box that lies inside one column or pontoon box `
          + '(x forward and y to port from the centre of the column pattern, z up from the keel)');
      }
    });
  }
}

function crossCheck(args) {
  const a = { ...dims(args), tanks: args.tanks, compartments: args.compartments };
  if (![...args.columns_m, ...args.pontoon_m, args.draft_m].every(v => v > 0)) return 'columns_m, pontoon_m and draft_m must be positive';
  if (!(args.kg_m >= 0)) return 'kg_m must be at least 0 (above the keel)';
  for (const [i, t] of (a.tanks || []).entries()) if (t.permeability !== undefined) return `tanks.${i}.permeability: permeability is a field of a compartment`;
  for (const [i, c] of (a.compartments || []).entries()) if (c.usable_fraction !== undefined) return `compartments.${i}.usable_fraction: usable_fraction is a field of a tank`;
  if (a.column_width_m > a.pontoon_width_m) return 'columns_m width must not exceed pontoon_m width: the columns stand on the pontoons';
  if (a.column_spacing_trans_m <= a.pontoon_width_m) return 'columns_m y spacing must exceed pontoon_m width';
  if (a.column_spacing_long_m <= a.column_length_m) return 'columns_m x spacing must exceed the column length';
  if (a.pontoon === 'ring' && a.column_spacing_long_m <= a.pontoon_width_m) {
    return 'columns_m x spacing must exceed pontoon_m width: the ring\'s cross pontoons would overlap';
  }
  if (!(a.pontoon_height_m < a.draft_m && a.draft_m < a.column_top_m)) return 'draft_m must lie between the pontoon height and the column top';
  return null;
}

/** Tanks and compartments as named x/y/z ranges: tank 1, tank 2, ... and compartment 1, ... */
function spaces(list, kind) {
  return (list || []).map((sp, i) => {
    const [x0, x1, y0, y1, z0, z1] = sp.box_m;
    return { ...sp, name: `${kind} ${i + 1}`, x_m: [x0, x1], y_m: [y0, y1], z_m: [z0, z1] };
  });
}

function compute(args) {
  const problem = crossCheck(args);
  const a = { ...dims(args), tanks: spaces(args.tanks, 'tank'), compartments: spaces(args.compartments, 'compartment') };
  if (problem) throw new RefusedInput(problem);
  const hull = boxes(a);
  checkSpaces(a, hull);
  const geo = {
    hull, diag: scaleDiag(hull), xAp: -(0.5 * a.column_spacing_long_m + 0.5 * a.column_length_m),
    length: a.column_spacing_long_m + a.column_length_m,
    volume: hull.reduce((s, [[x0, x1], [y0, y1], [z0, z1]]) => s + (x1 - x0) * (y1 - y0) * (z1 - z0), 0),
  };
  const level = hull.reduce((s, [[x0, x1], [y0, y1], [z0, z1]]) => s + (x1 - x0) * (y1 - y0) * Math.max(0, Math.min(z1, a.draft_m) - z0), 0);
  const disp = RHO * level;
  const notes = [];

  // Ballast balance (semisub_stability.ballast_balance).
  const tanks = a.tanks.map(t => ({ ...t, usable: t.usable_fraction ?? 1 }));
  const usable = tanks.map(t => (t.x_m[1] - t.x_m[0]) * (t.y_m[1] - t.y_m[0]) * (t.z_m[1] - t.z_m[0]) * t.usable * RHO);
  const total = fsum(usable);
  let required = disp - a.weight_t;
  let remaining = 0, worst = null;
  if (tanks.length) {
    const without = tanks.map((t, i) => [total - usable[i], t.name]);
    without.sort((p, q) => p[0] - q[0] || (p[1] < q[1] ? -1 : p[1] > q[1] ? 1 : 0));
    [remaining, worst] = without[0];
  }
  // Subtracting the light weight from the displacement loses a few ulps, which can switch a full
  // or empty tank to slack. As the module does, snap the ballast within 4 ulps of the
  // displacement onto 0, the reserve or the total (the first of the nearest, as Python's min).
  const boundary = [0, remaining, total].reduce((best, m) => (Math.abs(required - m) < Math.abs(required - best) ? m : best));
  if (Math.abs(required - boundary) <= 4 * ulp(disp)) required = boundary;
  // A weight above the displacement is a deficit no ballast removes: it is the margin (ballast_balance, #513).
  const margin = required >= 0 ? remaining - required : required;
  const fill = total > 0 && required > 0 ? required / total : 0;
  let bKg = null, bLcg = null, bTcg = null;
  if (required > 0 && fill > 0 && fill <= 1) {
    let m = [0, 0, 0];
    tanks.forEach((t, i) => {
      const h = (t.z_m[1] - t.z_m[0]) * t.usable * fill;
      m = add(m, scale([0.5 * (t.x_m[0] + t.x_m[1]), 0.5 * (t.y_m[0] + t.y_m[1]), t.z_m[0] + 0.5 * h], usable[i] * fill));
    });
    [bLcg, bTcg, bKg] = scale(m, 1 / required);
  }
  if (required < 0) notes.push(`The weight exceeds the displacement at the draft by ${(-required).toFixed(1)} t; no ballast is added and the upright figures are for the stated draft.`);
  if (fill > 1) notes.push('The tanks cannot hold the ballast needed for the draft.');
  let kg = a.kg_m, lcg = a.lcg_m;
  if (bKg !== null) {
    kg = (a.weight_t * a.kg_m + required * bKg) / disp;
    lcg = (a.weight_t * a.lcg_m + required * bLcg) / disp;
    if (Math.abs(bTcg) > 1e-9) notes.push(`The ballast TCG is ${bTcg >= 0 ? '+' : ''}${bTcg.toFixed(3)} m; G is kept on the centreline (stated limit).`);
  }
  let fsc = 0, fscLong = 0;
  if (fill <= 1) {
    for (const t of tanks) {
      if (fill * t.usable > 0 && fill * t.usable < 1) {
        const l = t.x_m[1] - t.x_m[0], b = t.y_m[1] - t.y_m[0];
        fsc += RHO * l * b ** 3 / 12;
        fscLong += RHO * b * l ** 3 / 12;
      }
    }
  }
  fsc /= disp; fscLong /= disp;

  // Upright.
  const g = [lcg, 0, kg];
  const pos = floatDamaged(geo, [], disp, 0, g, null);
  if (Math.abs(pos.draftMid - a.draft_m) > 1e-3 + Math.abs(pos.trimByStern)) {
    notes.push(`The condition floats at ${pos.draftMid.toFixed(3)} m at the column centre, trimmed ${pos.trimByStern.toFixed(3)} m by the stern.`);
  }
  const v = pos.volume, kb = pos.b[2], bmT = pos.iTrans / v, bmL = pos.iLong / v;
  // GM at the solved waterplane, I / V + n . (B - G), as digitalmodel since PRO-166: when the intact
  // float trims, the level-trim KB - KG is n . (B - G) cos(trim) and overstated GM (review of #455).
  const bMinusG = dot(pos.n, sub(pos.b, g));
  if (Math.abs(pos.thetaDeg) > 0.01) {
    notes.push(`The intact condition is trimmed ${Math.abs(pos.trimByStern).toFixed(3)} m by the ${pos.trimByStern > 0 ? 'stern' : 'head'} (${Math.abs(pos.thetaDeg).toFixed(2)} deg); GM and BM are taken at that waterplane.`);
  }

  // Each compartment flooded.
  const flooded = a.compartments.map(sp => floodedCase(geo, sp, disp, g, kg + fsc));

  return {
    result: {
      intact: {
        displacement_t: disp, volume_m3: v, waterplane_area_m2: pos.area, kb_m: kb, lcb_m: pos.b[0],
        bm_trans_m: bmT, bm_long_m: bmL, kg_m: kg, free_surface_correction_m: fsc,
        free_surface_correction_long_m: fscLong, gm_trans_m: bmT + bMinusG - fsc, gm_long_m: bmL + bMinusG - fscLong,
        assumptions: ['Displacement from the level waterline at draft_m; GM and BM at the solved waterplane, trimmed when G is off the column centre; G on the centreline; ballast in all tanks to the same fraction of usable height.'],
      },
      ballast: {
        required_t: required, usable_t: total, worst_unavailable_tank: worst, usable_with_one_unavailable_t: remaining,
        margin_with_one_unavailable_t: margin, fill_fraction: fill, sufficient_with_one_unavailable: margin >= 0,
        ballast_kg_m: bKg, ballast_lcg_m: bLcg, ballast_tcg_m: bTcg,
        assumptions: ['Water needed = displacement at draft_m - weight_t; each tank in turn taken as unavailable; sea water 1.025 t/m3.'],
      },
      flooded,
      notes,
    },
    method: 'Upright: hydrostatics of the column and pontoon boxes at draft_m; GM = KB + I/V - KG - FSC, FSC = sum(rho l b^3/12)/Delta '
      + '(b l^3/12 longitudinally) over slack tanks. Flooded: lost-buoyancy equilibrium solved at the actual heel with free trim; '
      + 'small-angle added-weight heel tan(phi) = w y_f / (Delta\' GM\') beside it.',
    references: ['SNAME, Principles of Naval Architecture, Vol. I, Ch. II (intact stability) and Ch. III (subdivision and damaged stability)'],
    assumptions: [
      'Four rectangular columns on a ring or twin rectangular pontoons; no braces, deck box or appurtenances in the buoyancy.',
      'One compartment open to the sea at a time, with its permeability; calm water, quasi-static, no wind moment.',
      'Tanks and compartments are rectangular boxes inside one hull box; tank free surface at the upright fill level.',
    ],
    validity_range: [
      'Feasibility screen only: it approves no design and applies or claims no class rule or criterion.',
      'Draft between the pontoon top and the column top. G on the centreline; a ballast TCG is reported, not applied.',
    ],
    warnings: notes.slice(),
  };
}

function floodedCase(geo, sp, disp, gIntact, kgFluid) {
  // As damaged_stability: kg_fluid (KG + free-surface correction) is also the VCG of G.
  const g = [gIntact[0], 0, kgFluid];
  const box = [sp.x_m, sp.y_m, sp.z_m];
  const comp = {
    name: sp.name, box, permeability: sp.permeability ?? 0.95,
    volume: (box[0][1] - box[0][0]) * (box[1][1] - box[1][0]) * (box[2][1] - box[2][0]),
  };
  let res = null, swept = null, lastError = null;
  for (const limit of SWEEP_LIMITS_DEG) {
    const heels = [];
    for (let h = 0; h <= limit + 1e-9; h += 0.5) heels.push(h);
    try {
      res = damagedStability(geo, comp, disp, g, kgFluid, heels);
      swept = limit;
      break;
    } catch (err) {
      if (!(err instanceof UnstableTrim)) throw err;
      lastError = err;
    }
  }
  const base = { compartment: sp.name, permeability: comp.permeability };
  if (!res) {
    const fixed = floatDamaged(geo, [comp], disp, 0, g, null, false);
    const gmLong = fixed.iLong / fixed.volume + dot(fixed.n, sub(fixed.b, [g[0], 0, kgFluid]));
    return {
      ...base, equilibrium_heel_deg: null, draft_m: null, trim_by_stern_m: null, gm_damaged_m: fixed.gm(kgFluid),
      flooded_volume_m3: fixed.flooded.reduce((s, f) => s + f[1], 0), small_angle_heel_deg: null,
      small_angle_differs_more_than_5pct: null, swept_to_deg: 0,
      note: `not solved: the damaged condition has no stable free-trim equilibrium near upright (damaged GM_L at level trim ${gmLong.toFixed(3)} m; ${lastError.message})`,
    };
  }
  const aw = addedWeight(geo, comp, disp, g, kgFluid);
  const w = aw.flood ? aw.flood.w : 0;
  const yF = aw.flood ? aw.flood.c[1] : 0;
  const small = aw.gm > 0 ? Math.atan(Math.abs(w * yF) / (aw.w2 * aw.gm)) * 180 / Math.PI : null;
  const eq = res.eqPos;
  const flooded = (eq || res.positions[0]).flooded.reduce((s, f) => s + f[1], 0);
  let note, differs = null;
  if (!eq) {
    note = `no equilibrium within the swept heel of ${swept} deg: the righting arm stays negative`;
  } else {
    const actual = Math.abs(res.eqHeel);
    differs = small === null ? null : (Math.abs(small - actual) > SMALL_ANGLE_NOTE_FRACTION * Math.max(actual, 1e-9) && actual > 1e-6);
    note = differs ? 'the small-angle heel differs from the heel solved at the actual angle by more than 5 %'
      : small !== null ? 'the small-angle heel is within 5 % of the solved heel' : 'the added-weight GM is not positive; no small-angle heel';
  }
  return {
    ...base, equilibrium_heel_deg: eq ? res.side * res.eqHeel : null, draft_m: eq ? eq.draftMid : null,
    trim_by_stern_m: eq ? eq.trimByStern : null, gm_damaged_m: res.gm, flooded_volume_m3: flooded,
    small_angle_heel_deg: small, small_angle_differs_more_than_5pct: differs, swept_to_deg: swept, note,
  };
}

const EXAMPLE = {
  pontoon: 'ring', columns_m: [12, 12, 60, 60, 36], pontoon_m: [12, 8], draft_m: 20, weight_t: 23000, kg_m: 24, lcg_m: 0,
  // Invented: four 16 x 11 x 7 m tanks in each side pontoon, 98 % usable, and one 2 m void at mid-length.
  tanks: [30, -30].flatMap(y => [-35, -17, 1, 19].map(x0 => ({ box_m: [x0, x0 + 16, y - 5.5, y + 5.5, 0.5, 7.5], usable_fraction: 0.98 }))),
  compartments: [{ box_m: [-1, 1, 24, 36, 0, 8], permeability: 0.95 }],
};

module.exports = {
  name: 'semisub_stability',
  title: 'Semisubmersible stability, intact and flooded',
  description: 'Four-column semisub: GM, ballast with a tank out, flooded heel. Weights exclude ballast.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks: [],
  portedFrom: ['digitalmodel.naval_architecture.semisub_stability.semisub_stability'],
  source: 'mcp-server/tools/semisub-stability.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand and closed-form checks in digitalmodel tests/naval_architecture/test_semisub_stability.py, named in the '
        + 'golden-case review basis: the upright ring example by hand (V = 29,952 m3, KB = 6.3077 m, BM = 17.538 m, GM = 4.598 m), '
        + 'the flooded case against the wall-sided closed solution of a box (13.635 deg), and the trimmed intact GM against a '
        + 'wall-sided solution of the ring trimmed 13.3 deg (GM_T 6.513 m). The golden cases were generated from digitalmodel '
        + 'naval_architecture.semisub_stability (d28bf023), so they are not an independent check. No published worked example is pinned.',
    },
    known_limits: [
      'Braces, deck box and appurtenances are left out of the buoyancy, so displacement and GM differ from the real hull by their share; the sign depends on where they sit.',
      'Calm water, quasi-static, no wind heeling moment: no intact or damaged stability criterion of any class or code is applied.',
      'One compartment flooded at a time; multiple-compartment damage is not covered.',
      'Free surface is taken at the upright fill level (small-angle form); at large heel the slack-tank effect can differ in either direction.',
      'G is kept on the centreline: a ballast TCG is reported but not applied, so a list from off-centre ballast is not in the heel.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    order: 41,
    label: { rank: 41, text: 'semisubmersible stability', intro: 'screen a semisubmersible\'s stability' },
    page: {
      rank: 41,
      summary: 'Intact GM with free-surface correction, ballast balance with one tank unavailable, and the heel and draft with '
        + 'one compartment flooded, for four columns on a ring or twin pontoons. Screening only; no class rule is applied.',
      basis: 'SNAME PNA Vol. I, Ch. II and III',
      example: 'An invented four-column semisubmersible on a ring pontoon floats at 20 m draft. What are its GM and ballast margin, '
        + 'and how far does it heel with one pontoon void flooded?',
    },
  },
};
