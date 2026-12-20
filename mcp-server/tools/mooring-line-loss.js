'use strict';

// Port of digitalmodel marine_ops.marine_engineering.mooring_analysis.spread_mooring_screen.screen
// with marine_ops.marine_analysis.catenary.multi_segment (PRO-134, digitalmodel #5474).
const { RefusedInput } = require('./common');

const MAX_LINES = 12;
const G = 1000; // kN -> N

// Brent's method on [a, b] with f(a), f(b) of opposite sign (as scipy.optimize.brentq).
function brentq(f, a, b, xtol, maxiter = 500) {
  let fa = f(a);
  let fb = f(b);
  if (fa === 0) return a;
  if (fb === 0) return b;
  if (fa * fb > 0) throw new RefusedInput('no solution in the search interval');
  let c = a; let fc = fa; let d = b - a; let e = d;
  for (let i = 0; i < maxiter; i += 1) {
    if (fb * fc > 0) { c = a; fc = fa; d = b - a; e = d; }
    if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
    const tol = 2 * Number.EPSILON * Math.abs(b) + 0.5 * xtol;
    const m = 0.5 * (c - b);
    if (Math.abs(m) <= tol || fb === 0) return b;
    if (Math.abs(e) >= tol && Math.abs(fa) > Math.abs(fb)) {
      const s = fb / fa;
      let p; let q;
      if (a === c) { p = 2 * m * s; q = 1 - s; } else {
        const qq = fa / fc; const r = fb / fc;
        p = s * (2 * m * qq * (qq - r) - (b - a) * (r - 1));
        q = (qq - 1) * (r - 1) * (s - 1);
      }
      if (p > 0) q = -q; else p = -p;
      if (2 * p < Math.min(3 * m * q - Math.abs(tol * q), Math.abs(e * q))) { e = d; d = p / q; } else { d = m; e = d; }
    } else { d = m; e = d; }
    a = b; fa = fb;
    b += Math.abs(d) > tol ? d : (m > 0 ? tol : -tol);
    fb = f(b);
  }
  return b;
}

// Span and rise of one suspended segment with forces (h, vBot) at its lower end.
function suspended(h, vBot, w, length, ea) {
  const vTop = vBot + w * length;
  const x = h / w * (Math.asinh(vTop / h) - Math.asinh(vBot / h)) + h * length / ea;
  const z = h / w * (Math.hypot(1, vTop / h) - Math.hypot(1, vBot / h)) + (vTop * vTop - vBot * vBot) / (2 * w * ea);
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
    states.push({ seg, top: Math.hypot(h, vTopSeg), bottom: Math.hypot(h, vBot), grounded: gLen });
  }
  return { x, z, anchorV, states, profile };
}

function solveLine(segments, span, rise, allowSlack, withProfile = false) {
  const totalW = segments.reduce((sum, s) => sum + s.w * s.length, 0);
  const totalL = segments.reduce((sum, s) => sum + s.length, 0);
  if (Math.hypot(span, rise) >= 3 * totalL) throw new RefusedInput('a line is far too short for its span');
  const tol = 1e-9 * totalW;
  const vForRise = h => {
    const err = v => forward(segments, h, v).z - rise;
    let hi = totalW;
    while (err(hi) < 0) { hi *= 2; if (hi > 1e6 * totalW) throw new RefusedInput('no vertical force reaches the fairlead height'); }
    if (err(0) >= 0) return 0;
    return brentq(err, 0, hi, tol);
  };
  const spanErr = h => forward(segments, h, vForRise(h)).x - span;
  const hLo = 1e-9 * totalW;
  const slack = spanErr(hLo) > 0;
  if (slack && !allowSlack) throw new RefusedInput('a line is slack at its pretension');
  let h = hLo;
  if (!slack) {
    let hHi = totalW;
    while (spanErr(hHi) < 0) { hHi *= 2; if (hHi > 1e9 * totalW) throw new RefusedInput('no horizontal tension reaches the span'); }
    h = brentq(spanErr, hLo, hHi, tol);
  }
  const vF = vForRise(h);
  const out = forward(segments, h, vF, withProfile);
  const segs = out.states.map(st => ({ name: st.seg.name, top: st.top, bottom: st.bottom, grounded: st.grounded, sf: st.seg.mbl / Math.max(st.top, st.bottom) }));
  const governing = segs.reduce((m, s) => (s.sf < m.sf ? s : m));
  return {
    h, vF, fairlead: Math.hypot(h, vF), anchor: Math.hypot(h, out.anchorV), anchorV: out.anchorV,
    grounded: segs.reduce((sum, s) => sum + s.grounded, 0), segs, governing, slack, profile: out.profile,
  };
}

function spanForPretension(segments, rise, pretension) {
  const totalW = segments.reduce((sum, s) => sum + s.w * s.length, 0);
  const totalL = segments.reduce((sum, s) => sum + s.length, 0);
  const error = span => solveLine(segments, span, rise, false).fairlead - pretension;
  const h0 = 1e-9 * totalW;
  const riseErr = v => forward(segments, h0, v).z - rise;
  let hiV = totalW;
  while (riseErr(hiV) < 0) { hiV *= 2; if (hiV > 1e6 * totalW) throw new RefusedInput('no vertical force reaches the fairlead height'); }
  const loV = brentq(riseErr, 0, hiV, 2e-12 * hiV);
  const lo = forward(segments, h0, loV).x * (1 + 1e-7) + 1e-6;
  if (error(lo) > 0) throw new RefusedInput('a pretension is below the weight of its hanging line');
  let hi = lo * 1.01;
  while (error(hi) < 0) { hi *= 1.05; if (hi > 3 * totalL) throw new RefusedInput('a pretension cannot be reached'); }
  return brentq(error, lo, hi, 1e-9);
}

function lineState(line, offset, depth, withProfile = false) {
  const fx = line.fairlead[0] + offset[0]; const fy = line.fairlead[1] + offset[1];
  const vx = line.anchor[0] - fx; const vy = line.anchor[1] - fy;
  const span = Math.hypot(vx, vy);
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
  const scale = Math.max(Math.hypot(...load), ...lines.map(l => l.pretension));
  const reach = Math.min(...lines.map(l => Math.hypot(l.anchor[0] - l.fairlead[0], l.anchor[1] - l.fairlead[1])));
  const residual = q => { const f = lineForce(lines, q, depth); return [(f[0] + load[0]) / scale, (f[1] + load[1]) / scale]; };
  const norm = r => Math.max(Math.abs(r[0]), Math.abs(r[1]));
  let q = [0, 0];
  let r = residual(q);
  for (let it = 0; it < 200 && norm(r) >= 1e-12; it += 1) {
    let step = solve2(stiffness(lines, q, depth), [r[0] * scale, r[1] * scale]);
    if (!step) step = [r[0] * reach * 0.01, r[1] * reach * 0.01];
    const len = Math.hypot(...step);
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
  if (norm(r) > 1e-8) throw new RefusedInput('no static equilibrium was found: the case has no restoring force');
  return q;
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

function runCase(lines, load, depth, removed, hull) {
  const active = lines.filter(l => l.name !== removed);
  const q = equilibrium(active, load, depth);
  const k = stiffness(active, q, depth);
  const rows = active.map(line => {
    const st = { ...lineState(line, q, depth, hull.length > 0), q };
    const row = {
      line: line.name,
      fairlead_tension_kn: st.res.fairlead / G,
      horizontal_tension_kn: st.res.h / G,
      anchor_tension_kn: st.res.anchor / G,
      grounded_length_m: st.res.grounded,
      slack: st.res.slack,
      min_safety_factor: st.res.governing.sf,
      governing_segment: st.res.governing.name,
    };
    if (hull.length) row.clearance = Object.fromEntries(hull.map(p => [p.name, clearance(st, depth, p.point)]));
    return row;
  });
  const governing = rows.reduce((m, rr) => (rr.min_safety_factor < m.min_safety_factor ? rr : m));
  return {
    removed_line: removed,
    offset_m: Math.hypot(...q), offset_x_m: q[0], offset_y_m: q[1],
    stiffness_kn_per_m: k.map(row => row.map(v => v / G)),
    min_safety_factor: governing.min_safety_factor, governing_line: governing.line,
    lines: rows,
  };
}

const num = (min, max, description) => ({ type: 'number', minimum: min, maximum: max, ...(description ? { description } : {}) });
const xyz = { type: 'array', minItems: 3, maxItems: 3, items: { type: 'number' } };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['depth_m', 'lines', 'load_kn', 'load_deg'],
  properties: {
    depth_m: num(10, 3000, '[m]'),
    lines: {
      type: 'array', minItems: 3, maxItems: MAX_LINES,
      items: {
        type: 'object', additionalProperties: false, required: ['xyz_m', 'pre_kn', 'segs'],
        properties: {
          xyz_m: { ...xyz, description: 'Fairlead [m]' },
          az_deg: num(0, 360, '[deg]'),
          pre_kn: num(1, 1e5, '[kN]'),
          segs: {
            type: 'array', minItems: 1, maxItems: 5,
            items: { type: 'array', minItems: 4, maxItems: 4, items: { type: 'number', exclusiveMinimum: 0 } },
            description: 'From anchor: length [m], wet weight [kN/m], EA [kN], MBL [kN]',
          },
        },
      },
    },
    load_kn: num(0, 1e5, '[kN]'),
    load_deg: num(0, 360, '[deg]'),
    hull_m: { type: 'array', maxItems: 4, items: xyz, description: '[m]' },
  },
};

function crossCheck(args) {
  for (const [i, l] of args.lines.entries()) {
    const name = `line ${i + 1}`;
    if (l.xyz_m.some(v => !Number.isFinite(v) || Math.abs(v) > 3000)) return `lines: ${name} xyz_m must be finite and within 3000 m`;
    if (l.segs.some(sg => sg[0] > 1e4 || sg[1] > 20 || sg[2] > 1e8 || sg[3] > 1e5)) return `lines: ${name} segs must be at most 10000 m, 20 kN/m, 1e8 kN and 1e5 kN`;
    const z = l.xyz_m[2];
    if (!(z > -args.depth_m && z <= 0)) return `lines: fairlead z of ${name} must be between -depth_m and 0`;
    if (l.az_deg === undefined && Math.hypot(l.xyz_m[0], l.xyz_m[1]) === 0) return `lines: ${name} needs az_deg (its fairlead is on the centre)`;
  }
  return null;
}

function compute(args) {
  const depth = args.depth_m;
  const lines = args.lines.map((l, i) => ({
    name: `L${i + 1}`,
    fairlead: l.xyz_m,
    pretension: l.pre_kn * G,
    azimuth: l.az_deg !== undefined ? l.az_deg * Math.PI / 180 : Math.atan2(l.xyz_m[1], l.xyz_m[0]),
    segments: l.segs.map((sg, j) => ({ name: `segment ${j + 1}`, length: sg[0], w: sg[1] * G, ea: sg[2] * G, mbl: sg[3] * G })),
  }));
  for (const line of lines) {
    const span = spanForPretension(line.segments, depth + line.fairlead[2], line.pretension);
    line.anchor = [line.fairlead[0] + span * Math.cos(line.azimuth), line.fairlead[1] + span * Math.sin(line.azimuth)];
  }
  const heading = args.load_deg * Math.PI / 180;
  const load = [args.load_kn * G * Math.cos(heading), args.load_kn * G * Math.sin(heading)];
  const hull = (args.hull_m || []).map((point, i) => ({ name: `point ${i + 1}`, point }));
  const intact = runCase(lines, load, depth, null, hull);
  const removed = lines.map(l => runCase(lines, load, depth, l.name, hull));
  const worst = removed.reduce((m, c) => (c.min_safety_factor < m.min_safety_factor ? c : m));
  const largest = removed.reduce((m, c) => (c.offset_m > m.offset_m ? c : m));
  const u = [Math.cos(heading), Math.sin(heading)];
  const k = intact.stiffness_kn_per_m;
  const result = {
    worst_line_to_lose: worst.removed_line,
    worst_case_min_safety_factor: worst.min_safety_factor,
    largest_offset_line_lost: largest.removed_line,
    largest_offset_m: largest.offset_m,
    intact_stiffness_along_load_kn_per_m: u[0] * (k[0][0] * u[0] + k[0][1] * u[1]) + u[1] * (k[1][0] * u[0] + k[1][1] * u[1]),
    anchors_m: lines.map(l => l.anchor),
    intact,
    line_removed: removed,
  };
  return {
    result,
    method: 'Each line is an elastic multi-segment catenary: H constant, V rising by w L per segment, the grounded part on a '
      + 'frictionless bed at tension H. Anchors are placed so each line carries its pretension at zero offset. The surge and sway offset '
      + 'balances the load with the fairlead horizontal tensions; stiffness is the central difference of the line force. Every single line '
      + 'is removed in turn and the worst line is the case with the smallest safety factor (MBL / largest segment tension).',
    references: ['Jonkman, NREL/TP-500-41958 (2007), Eqs. 2-38 (C_B = 0); Irvine, Cable Structures (1981), Sec. 2.2; as implemented by digitalmodel spread_mooring_screen'],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: 'main',
      section: 'marine_ops.marine_engineering.mooring_analysis.spread_mooring_screen.screen',
      note: 'Quasi-static feasibility screen. No mooring code acceptance is evaluated.',
    }],
    assumptions: [
      'Quasi-static offset only. The transient overshoot after a line breaks is not included; it needs a time-domain analysis.',
      'Surge and sway only (no yaw, heave, pitch or roll); no current, wave or dynamic load on the lines.',
      'Flat frictionless seabed at the anchor depth; every segment sinks. A line shorter than its zero-tension span is slack and carries no horizontal force.',
      'Signed clearance: hull point elevation minus line elevation at the point\'s station in the line\'s vertical plane; negative means contact.',
    ],
    validity_range: [
      `At most ${MAX_LINES} lines, so that a call ends within 5 s.`,
      'Screening only. It approves no design.',
    ],
    warnings: [],
  };
}

module.exports = {
  name: 'mooring_line_loss',
  title: 'Spread mooring, intact and one line lost',
  description: 'Spread mooring, intact and each line lost: offset, tensions, safety factor, stiffness, worst line.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: [
    'digitalmodel.marine_ops.marine_engineering.mooring_analysis.spread_mooring_screen.screen',
    'digitalmodel.marine_ops.marine_analysis.catenary.multi_segment.solve_line',
  ],
  source: 'mcp-server/tools/mooring-line-loss.js',
  links: {},
  example: null, // set below
  catalog: {
    label: { text: 'mooring line loss', intro: 'screen a spread mooring with one line lost' },
    page: {
      summary: 'Quasi-static offset, line tensions, smallest safety factor and stiffness of a spread mooring of chain and '
        + 'polyester lines, intact and with each single line removed, the worst line found from every case, and signed hull clearance. '
        + 'The transient overshoot after a break is not included.',
      basis: 'Elastic multi-segment catenary (Jonkman 2007; Irvine 1981) as implemented by digitalmodel',
      example: 'Invented case: four chain lines at 90 degrees in 200 m of water, 1000 kN pretension each, 400 kN load along x. '
        + 'Which line is the worst to lose?',
    },
  },
};

// Invented four-line example (the hand-worked symmetric case of digitalmodel's test).
module.exports.example = {
  depth_m: 200,
  lines: [[30, 0], [0, 30], [-30, 0], [0, -30]].map(([x, y]) => ({ xyz_m: [x, y, -10], pre_kn: 1000, segs: [[1000, 1.5, 700000, 8000]] })),
  load_kn: 400,
  load_deg: 0,
};
