'use strict';

// Port of digitalmodel marine_ops.marine_engineering.mooring_analysis.spread_mooring_screen.screen
// with marine_ops.marine_analysis.catenary.multi_segment (PRO-134, digitalmodel #5474).
const { RefusedInput } = require('./common');
const { atMost, atLeast, exceeds } = require('../limits');

const REFERENCE = 'J. Jonkman, NREL/TP-500-41958 (2007), Eqs. (2-35) and (2-37) with zero seabed friction';
const LIMITS = [
  'The transient overshoot after a line breaks is not included. A time-domain analysis is needed for peak loads.',
  'Surge and sway only. No rotations, heave, current or wave forces on the lines.',
  'Each segment sinks and stretches linearly. The seabed is flat and frictionless. Slack lines have negligible horizontal force.',
  'Clearance is a vertical projection. Check the out-of-plane distance before inferring contact. Slack lines and points outside the span have no clearance result.',
];

const { abs, asinh, atan2, cos, hypot, max, min, PI, sin } = Math;
const { EPSILON } = Number;
const MAX_LINES = 12;
const N_PER_KN = 1000; // kN -> N

// Brent's method on [a, b] with f(a), f(b) of opposite sign (as scipy.optimize.brentq).
function brentq(f, a, b, xtol, rtol = 1e-14) {
  let fa = f(a);
  let fb = f(b);
  if (fa === 0) return a;
  if (fb === 0) return b;
  if (fa * fb > 0) throw new RefusedInput('lines: check segment properties and pretension. No catenary solution in the search interval');
  let c = a; let fc = fa; let d = b - a; let e = d;
  for (let i = 0; i < 500; i += 1) {
    if (fb * fc > 0) { c = a; fc = fa; d = b - a; e = d; }
    if (abs(fc) < abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
    const tol = 0.5 * (rtol * abs(b) + xtol);
    const m = 0.5 * (c - b);
    if (abs(m) <= tol || fb === 0) return b;
    if (abs(e) >= tol && abs(fa) > abs(fb)) {
      const s = fb / fa;
      let p; let q;
      if (a === c) { p = 2 * m * s; q = 1 - s; } else {
        const qq = fa / fc; const r = fb / fc;
        p = s * (2 * m * qq * (qq - r) - (b - a) * (r - 1));
        q = (qq - 1) * (r - 1) * (s - 1);
      }
      if (p > 0) q = -q; else p = -p;
      if (2 * p < min(3 * m * q - abs(tol * q), abs(e * q))) { e = d; d = p / q; } else { d = m; e = d; }
    } else { d = m; e = d; }
    a = b; fa = fb;
    b += abs(d) > tol ? d : (m > 0 ? tol : -tol);
    fb = f(b);
  }
  throw new RefusedInput('lines: the catenary solve did not converge');
}

function segmentRise(h, vBot, vTop, w, ea) {
  return h / w * (hypot(1, vTop / h) - hypot(1, vBot / h)) + (vTop * vTop - vBot * vBot) / (2 * w * ea);
}

// As in digitalmodel._vertical_force, avoid building states and profiles for trial vertical forces.
function riseAt(segments, h, vTop, i = segments.length - 1) {
  if (i < 0 || vTop <= 0) return 0;
  const { w, length, ea } = segments[i];
  const vBot = max(0, vTop - w * length);
  const suspendedLength = vBot > 0 ? length : vTop / w;
  return riseAt(segments, h, vBot, i - 1) + segmentRise(h, vBot, vBot + w * suspendedLength, w, ea);
}

// Span and rise of one suspended segment with forces (h, vBot) at its lower end.
function suspended(h, vBot, w, length, ea) {
  const vTop = vBot + w * length;
  const x = h / w * (asinh(vTop / h) - asinh(vBot / h)) + h * length / ea;
  const z = segmentRise(h, vBot, vTop, w, ea);
  return [x, z];
}

// Walk down from the fairlead; once the vertical force is used up the rest lies on the bed.
function forward(segments, h, vFairlead, withProfile = false) {
  let vTop = vFairlead;
  const pieces = [];
  for (const seg of [...segments].reverse()) {
    if (vTop <= 0) { pieces.push([seg, 0, 0, seg.length]); continue; }
    const vBot = vTop - seg.w * seg.length;
    if (vBot >= 0) { pieces.push([seg, vBot, seg.length, 0]); vTop = vBot; } else {
      const s = vTop / seg.w;
      pieces.push([seg, 0, s, seg.length - s]);
      vTop = 0;
    }
  }
  const anchorV = pieces.length && pieces[pieces.length - 1][3] === 0 ? vTop : 0;
  let x = 0; let z = 0;
  const profile = withProfile ? [[0, 0]] : null;
  const states = [];
  for (const [seg, vBot, sLen, gLen] of pieces.reverse()) {
    if (gLen > 0) { x += gLen * (1 + h / seg.ea); if (profile) profile.push([x, z]); }
    if (sLen > 0) {
      if (profile) {
        const n = 199; // 200 points per suspended part, as digitalmodel (profile_points=200)
        for (let k = 1; k <= n; k += 1) {
          const [dx, dz] = suspended(h, vBot, seg.w, sLen * k / n, seg.ea);
          profile.push([x + dx, z + dz]);
        }
      }
      const [dx, dz] = suspended(h, vBot, seg.w, sLen, seg.ea);
      x += dx; z += dz;
    }
    const vTopSeg = vBot + seg.w * sLen;
    states.push({ seg, top: hypot(h, vTopSeg), bottom: hypot(h, vBot), grounded: gLen });
  }
  return { x, z, anchorV, states, profile };
}

function solveLine(segments, span, rise, allowSlack, withProfile = false) {
  const totalW = segments.reduce((sum, s) => sum + s.w * s.length, 0);
  const totalL = segments.reduce((sum, s) => sum + s.length, 0);
  if (!(span > 0)) throw new RefusedInput('lines: the horizontal span must be positive');
  if (hypot(span, rise) >= 3 * totalL) throw new RefusedInput('lines: a line is far too short for its span');
  const tol = 1e-9 * totalW;
  const vForRise = h => {
    const err = v => riseAt(segments, h, v) - rise;
    let hi = totalW;
    while (err(hi) < 0) { hi *= 2; if (hi > 1e6 * totalW) throw new RefusedInput('lines: no vertical force reaches the fairlead height'); }
    if (err(0) >= 0) return 0;
    return brentq(err, 0, hi, tol);
  };
  const spanErr = h => forward(segments, h, vForRise(h)).x - span;
  const hLo = 1e-9 * totalW;
  const slack = spanErr(hLo) > 0;
  if (slack && !allowSlack) throw new RefusedInput('lines: a line is slack at its pretension');
  let h = hLo;
  if (!slack) {
    let hHi = totalW;
    while (spanErr(hHi) < 0) { hHi *= 2; if (hHi > 1e9 * totalW) throw new RefusedInput('lines: no horizontal tension reaches the span'); }
    h = brentq(spanErr, hLo, hHi, tol);
  }
  const vF = vForRise(h);
  const out = forward(segments, h, vF, withProfile);
  const segs = out.states.map(st => ({ name: st.seg.name, top: st.top, bottom: st.bottom, grounded: st.grounded, sf: st.seg.mbl / max(st.top, st.bottom) }));
  const governing = segs.reduce((m, s) => (s.sf < m.sf ? s : m));
  return {
    h, vF, fairlead: hypot(h, vF), anchor: hypot(h, out.anchorV), anchorV: out.anchorV,
    grounded: segs.reduce((sum, s) => sum + s.grounded, 0), segs, governing, slack, profile: out.profile,
  };
}

function spanForPretension(segments, rise, pretension) {
  const totalW = segments.reduce((sum, s) => sum + s.w * s.length, 0);
  const totalL = segments.reduce((sum, s) => sum + s.length, 0);
  if (!(totalW * 1e-9 > 0)) throw new RefusedInput('lines: the line weight is outside the numeric range of this screen');
  const error = span => solveLine(segments, span, rise, false).fairlead - pretension;
  const h0 = 1e-9 * totalW;
  const riseErr = v => riseAt(segments, h0, v) - rise;
  let hiV = totalW;
  while (riseErr(hiV) < 0) { hiV *= 2; if (hiV > 1e6 * totalW) throw new RefusedInput('lines: no vertical force reaches the fairlead height'); }
  const loV = brentq(riseErr, 0, hiV, 2e-12, 4 * EPSILON);
  const lo = forward(segments, h0, loV).x * (1 + 1e-7) + 1e-6;
  if (error(lo) > 0) throw new RefusedInput('lines: pre_kn is below the weight of the hanging part. Increase pretension or check the wet weight in kN/m');
  let hi = lo * 1.01;
  while (error(hi) < 0) { hi *= 1.05; if (hi > 3 * totalL) throw new RefusedInput('lines: the specified pre_kn cannot be reached'); }
  return brentq(error, lo, hi, 1e-9, 1e-13);
}

function lineState(line, offset, depth, withProfile = false) {
  const fx = line.fairlead[0] + offset[0]; const fy = line.fairlead[1] + offset[1];
  const vx = line.anchor[0] - fx; const vy = line.anchor[1] - fy;
  const span = hypot(vx, vy);
  const res = solveLine(line.segments, span, depth + line.fairlead[2], true, withProfile);
  return { res, force: [res.h * vx / span, res.h * vy / span], span, unit: [vx / span, vy / span], fair: [fx, fy] };
}

const lineForce = (lines, q, depth) => lines.reduce((acc, l) => { const f = lineState(l, q, depth).force; return [acc[0] + f[0], acc[1] + f[1]]; }, [0, 0]);

function stiffness(lines, q, depth, step = 0.05) {
  const k = [[0, 0], [0, 0]];
  for (let j = 0; j < 2; j += 1) {
    const p = [...q]; const m = [...q]; p[j] += step; m[j] -= step;
    const fp = lineForce(lines, p, depth); const fm = lineForce(lines, m, depth);
    k[0][j] = -(fp[0] - fm[0]) / (2 * step);
    k[1][j] = -(fp[1] - fm[1]) / (2 * step);
  }
  return k;
}

function solve2(k, r) {
  const det = k[0][0] * k[1][1] - k[0][1] * k[1][0];
  if (!det) return null;
  return [(r[0] * k[1][1] - k[0][1] * r[1]) / det, (k[0][0] * r[1] - r[0] * k[1][0]) / det];
}

// Damped Newton from zero offset (as the Python screen before its scipy polish).
function equilibrium(lines, load, depth) {
  const maxPre = max(...lines.map(l => l.pretension));
  const scale = max(hypot(...load), maxPre);
  const reach = min(...lines.map(l => hypot(l.anchor[0] - l.fairlead[0], l.anchor[1] - l.fairlead[1])));
  const residual = q => { const f = lineForce(lines, q, depth); return [(f[0] + load[0]) / scale, (f[1] + load[1]) / scale]; };
  const norm = r => max(abs(r[0]), abs(r[1]));
  let q = [0, 0];
  let r = residual(q);
  for (let it = 0; it < 200 && norm(r) >= 1e-12; it += 1) {
    let step = solve2(stiffness(lines, q, depth), [r[0] * scale, r[1] * scale]);
    if (!step) step = r.map(v => v * scale / maxPre * reach * 0.01);
    const len = hypot(...step);
    if (len > 0.1 * reach) step = step.map(s => s * 0.1 * reach / len);
    let trial = null;
    for (let k = 0; k < 40; k += 1) {
      try { trial = residual([q[0] + step[0], q[1] + step[1]]); } catch (e) { if (!(e instanceof RefusedInput)) throw e; trial = null; }
      if (trial && norm(trial) < norm(r)) break;
      trial = null;
      step = step.map(s => s * 0.5);
    }
    if (!trial) break;
    q = [q[0] + step[0], q[1] + step[1]];
    r = trial;
  }
  if (!(norm(r) <= 1e-8)) throw new RefusedInput('no static equilibrium was found. Check lines, load_kn and load_deg');
  // Do not report translations smaller than the floating-point resolution of the anchor span.
  return q.map(v => abs(v) < EPSILON * reach ? 0 : v);
}

function clearance(st, depth, point) {
  if (st.res.slack) return { status: 'not_evaluated', reason: 'line is slack; its shape on the bed is not modelled' };
  const rx = point[0] + st.q[0] - st.fair[0]; const ry = point[1] + st.q[1] - st.fair[1];
  const along = rx * st.unit[0] + ry * st.unit[1];
  const across = -rx * st.unit[1] + ry * st.unit[0];
  if (!(along >= 0 && along <= st.span)) return { status: 'not_evaluated', reason: 'hull point is outside the line\'s horizontal span' };
  const xa = st.span - along;
  const prof = st.res.profile;
  let i = 1;
  while (i < prof.length - 1 && prof[i][0] < xa) i += 1;
  const [x0, z0] = prof[i - 1]; const [x1, z1] = prof[i];
  const zLine = (x1 === x0 ? z1 : z0 + (z1 - z0) * (xa - x0) / (x1 - x0)) - depth;
  return { status: 'evaluated', signed_clearance_m: point[2] - zLine, out_of_plane_offset_m: across, line_elevation_m: zLine };
}

function runCase(lines, load, depth, removed, hull, warnings) {
  const active = lines.filter(l => l.name !== removed);
  const q = equilibrium(active, load, depth);
  const k = stiffness(active, q, depth);
  const past = active.filter(l => (l.anchor[0] - l.fairlead[0] - q[0]) * cos(l.azimuth)
    + (l.anchor[1] - l.fairlead[1] - q[1]) * sin(l.azimuth) <= 0);
  if (past.length) {
    const condition = removed ? 'Loss of ' + removed : 'Intact spread';
    warnings.push(`${condition} puts the fairlead at or beyond the anchor along the original azimuth for ${past.map(l => l.name).join(', ')}.`);
  }
  const rows = active.map(line => {
    const st = { ...lineState(line, q, depth, hull.length > 0), q };
    const row = {
      line: line.name,
      fairlead_tension_kn: st.res.fairlead / N_PER_KN,
      horizontal_tension_kn: st.res.h / N_PER_KN,
      anchor_tension_kn: st.res.anchor / N_PER_KN,
      grounded_length_m: st.res.grounded,
      slack: st.res.slack,
      min_safety_factor: st.res.governing.sf,
      governing_segment: st.res.governing.name,
    };
    if (hull.length) row.clearance = Object.fromEntries(hull.map(p => [p.name, clearance(st, depth, p.point)]));
    return row;
  });
  const lowest = min(...rows.map(row => row.min_safety_factor));
  const governing = rows.find(row => atMost(row.min_safety_factor, lowest));
  return {
    removed_line: removed,
    offset_m: hypot(...q), offset_x_m: q[0], offset_y_m: q[1],
    stiffness_kn_per_m: {
      k_xx: k[0][0] / N_PER_KN, k_xy: k[0][1] / N_PER_KN,
      k_yx: k[1][0] / N_PER_KN, k_yy: k[1][1] / N_PER_KN,
    },
    min_safety_factor: lowest, governing_line: governing.line,
    lines: rows,
  };
}

const num = (minimum, maximum, description, title) => ({ type: 'number', minimum, maximum, description, title });
const xyz = { type: 'array', title: 'x,y,z [m]', description: 'Position relative to still water [m]', minItems: 3, maxItems: 3, items: { type: 'number' } };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['water_depth_m', 'lines', 'load_kn', 'load_deg'],
  properties: {
    water_depth_m: num(10, 3000, 'Water depth [m]', '[m]'),
    lines: {
      type: 'array', minItems: 3, maxItems: MAX_LINES,
      title: 'Fairlead xyz, radial default',
      description: 'Fairlead xyz in m, azimuth, pretension in kN and segments from anchor to fairlead',
      items: {
        type: 'object', additionalProperties: false, required: ['xyz_m', 'pre_kn', 'segs'],
        properties: {
          xyz_m: { ...xyz, description: 'Fairlead [m]' },
          az_deg: num(0, 360, 'Azimuth from fairlead to anchor [deg]', 'CCW from +x [deg]'),
          pre_kn: num(1, 1e5, '[kN]'),
          segs: {
            type: 'array', minItems: 1, maxItems: 5,
            items: { type: 'array', minItems: 4, maxItems: 4, items: { type: 'number', exclusiveMinimum: 0 } },
            description: 'From anchor: length [m], wet weight [kN/m], EA [kN], MBL [kN]',
          },
        },
      },
    },
    load_kn: num(0, 1e5, 'Steady horizontal load [kN]', '[kN]'),
    load_deg: num(0, 360, 'Force direction anticlockwise from +x [deg]', 'CCW from +x [deg]'),
    hull_m: { type: 'array', maxItems: 4, items: xyz, description: 'Hull clearance points [m]', title: '[m]' },
  },
};

function crossCheck(args) {
  for (const [i, l] of args.lines.entries()) {
    const name = `line ${i + 1}`;
    if (l.xyz_m.some(v => !Number.isFinite(v) || exceeds(abs(v), 3000))) return `lines: ${name} xyz_m must be finite and within 3000 m`;
    if (l.segs.some(sg => exceeds(sg[0], 1e4) || exceeds(sg[1], 20) || exceeds(sg[2], 1e8) || exceeds(sg[3], 1e5))) return `lines: ${name} segs must be at most 10000 m, 20 kN/m, 1e8 kN and 1e5 kN`;
    const z = l.xyz_m[2];
    if (!(z > -args.water_depth_m && atMost(z, 0))) return `lines: fairlead z of ${name} must be between -water_depth_m and 0`;
    if (l.az_deg === undefined && hypot(l.xyz_m[0], l.xyz_m[1]) === 0) return `lines: ${name} needs az_deg (its fairlead is on the centre)`;
  }
  return null;
}

// The four numbers in a segment have different units. The shared array echo assumes one unit.
function comparison(args) {
  const parts = [`water_depth_m read as ${args.water_depth_m} m`, `load_kn read as ${args.load_kn} kN`,
    `load_deg read as ${args.load_deg} deg`];
  for (const [i, line] of args.lines.entries()) {
    parts.push(`L${i + 1} lines.xyz_m read as (${line.xyz_m.join(', ')}) m`, `lines.pre_kn read as ${line.pre_kn} kN`);
    if (line.az_deg !== undefined) parts.push(`lines.az_deg read as ${line.az_deg} deg`);
    const segments = line.segs.map(([l, w, ea, mbl]) => `(${l} m, ${w} kN/m, ${ea} kN EA, ${mbl} kN MBL)`);
    parts.push(`lines.segs read as ${segments.join(', ')}`);
  }
  for (const point of args.hull_m || []) parts.push(`hull_m read as (${point.join(', ')}) m`);
  return `Compare these values with the source. ${parts.join('. ')}. A wrong unit can still give a plausible value.`;
}

function compute(args) {
  const depth = args.water_depth_m;
  const lines = args.lines.map((l, i) => ({
    name: `L${i + 1}`,
    fairlead: l.xyz_m,
    pretension: l.pre_kn * N_PER_KN,
    azimuth: l.az_deg !== undefined ? l.az_deg * PI / 180 : atan2(l.xyz_m[1], l.xyz_m[0]),
    segments: l.segs.map((sg, j) => ({ name: `segment ${j + 1}`, length: sg[0], w: sg[1] * N_PER_KN, ea: sg[2] * N_PER_KN, mbl: sg[3] * N_PER_KN })),
  }));
  for (const line of lines) {
    const span = spanForPretension(line.segments, depth + line.fairlead[2], line.pretension);
    line.anchor = [line.fairlead[0] + span * cos(line.azimuth), line.fairlead[1] + span * sin(line.azimuth)];
  }
  const heading = args.load_deg * PI / 180;
  const load = [args.load_kn * N_PER_KN * cos(heading), args.load_kn * N_PER_KN * sin(heading)];
  const hull = (args.hull_m || []).map((point, i) => ({ name: `point ${i + 1}`, point }));
  // digitalmodel._pattern_check compares the resultant to the sum of horizontal pretensions.
  const warnings = [];
  const forces = lines.map(l => lineState(l, [0, 0], depth).force);
  const total = forces.reduce((sum, f) => sum + hypot(...f), 0);
  const resultant = forces.reduce(([x, y], f) => [x + f[0], y + f[1]], [0, 0]);
  if (exceeds(hypot(...resultant), 1e-6 * total)) {
    warnings.push('The pretensions do not balance at zero offset. The platform moves even without an external load.');
  }
  const intact = runCase(lines, load, depth, null, hull, warnings);
  const removed = lines.map(l => runCase(lines, load, depth, l.name, hull, warnings));
  // Mirror-image losses may differ by solver roundoff. Keep the extrema, breaking only label ties.
  const worst = min(...removed.map(c => c.min_safety_factor));
  const largest = max(...removed.map(c => c.offset_m));
  function lossLabel(field, compare, value, quantity) {
    const tied = removed.filter(c => compare(c[field], value)).map(c => c.removed_line);
    if (tied.length > 1) warnings.push(`${tied.join(', ')} tie for ${quantity} within 1e-9 relative. The first is named.`);
    return tied[0];
  }
  const u = [cos(heading), sin(heading)];
  const { k_xx, k_xy, k_yx, k_yy } = intact.stiffness_kn_per_m;
  const result = {
    worst_line_to_lose: lossLabel('min_safety_factor', atMost, worst, 'lowest safety factor'),
    worst_case_min_safety_factor: worst,
    largest_offset_line_lost: lossLabel('offset_m', atLeast, largest, 'largest offset'),
    largest_offset_m: largest,
    intact_stiffness_along_load_kn_per_m: u[0] * (k_xx * u[0] + k_xy * u[1]) + u[1] * (k_yx * u[0] + k_yy * u[1]),
    anchors_m: lines.map(({ anchor: [anchor_x_m, anchor_y_m] }) => ({ anchor_x_m, anchor_y_m })),
    intact,
    line_removed: removed,
  };
  return {
    result,
    method: 'At zero offset, place anchors to match each fairlead pretension. Each suspended elastic catenary segment '
      + 'has constant horizontal tension H and vertical tension change wL. Grounded tension is H. Solve load + sum of '
      + 'horizontal line forces = 0 intact and after removing each line. Stiffness K = -dF/dq uses central differences '
      + 'at ±0.05 m. The lowest segment MBL / peak static segment tension identifies the worst loss. '
      + 'The largest offset is ranked separately. Line labels use input order for ties within 1e-9 relative.',
    references: [REFERENCE],
    citations: [{
      code_id: 'nrel-tp-500-41958', publisher: 'NREL', revision: '2007', section: 'Equations (2-35) and (2-37)',
      note: 'Elastic catenary with zero seabed friction, applied segment by segment.',
    }],
    assumptions: [
      'Positions and offsets are in m, forces and EA in kN, wet weight in kN/m and stiffness in kN/m. Safety factors are dimensionless.',
      'Elevations increase upwards from still water. Angles increase anticlockwise from +x. Load heading points along the force. '
        + 'Omitted line azimuths point radially outwards from the origin.',
      'Signed clearance is hull elevation minus interpolated line elevation at the projected station. A negative value indicates potential interference.',
      ...LIMITS,
    ],
    validity_range: [
      `Use 3 to ${MAX_LINES} lines with 1 to 5 segments each, 10 to 3000 m of water and up to four hull points.`,
      'Quasi-static screening only. No allowable offset or required safety factor is applied. This screen approves no design.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'mooring_line_loss',
  title: 'Spread mooring line loss',
  description: 'Quasi-static spread mooring, intact and after each line breaks. Find the worst line to lose, surge and sway offsets, '
    + 'fairlead and anchor tensions, minimum safety factor, stiffness and signed hull clearance. Excludes transient overshoot.',
  listDescription: 'Static offset and worst line, intact and each line lost.',
  inputSchema,
  aliases: { depth_m: 'water_depth_m' },
  comparison,
  crossCheck,
  compute,
  unitChecks: [{
    relation: a => a.lines.some(l => exceeds(l.pre_kn, l.segs.at(-1)[3]))
      ? 'Check pre_kn and MBL in kN. Pretension exceeds the breaking load of a fairlead segment.' : null,
    ordinary: 'fairlead pretension is less than the breaking load of the fairlead segment',
  }],
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'Five cases against digitalmodel spread_mooring_screen.screen and multi_segment.solve_line at f081f7c5. '
        + 'Separate hand checks cover the symmetric spread, force balance and the governing safety factor. No published spread benchmark.',
    },
    known_limits: LIMITS,
  },
  portedFrom: [
    'digitalmodel.marine_ops.marine_engineering.mooring_analysis.spread_mooring_screen.screen',
    'digitalmodel.marine_ops.marine_analysis.catenary.multi_segment.solve_line',
  ],
  source: 'mcp-server/tools/mooring-line-loss.js',
  links: {},
  example: {
    water_depth_m: 200,
    lines: [[30, 0], [0, 30], [-30, 0], [0, -30]].map(([x, y]) => ({
      xyz_m: [x, y, -10], pre_kn: 1000, segs: [[1000, 1.5, 700000, 8000]],
    })),
    load_kn: 400,
    load_deg: 0,
  },
  catalog: {
    label: { text: 'mooring line loss', intro: 'screen a spread mooring with one line lost' },
    page: {
      summary: 'Find the lowest safety factor and largest offset across all single-line losses. Excludes transient overshoot.',
      basis: 'Elastic catenary per segment, Jonkman (2007), Eqs. (2-35) and (2-37)',
      example: 'Screen four identical chain lines at right angles in 200 m of water with 1000 kN pretension each. '
        + 'A 400 kN load pushes along +x. Identify the worst line to lose.',
    },
  },
};
