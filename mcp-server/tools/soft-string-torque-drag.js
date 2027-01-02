'use strict';

// Soft-string torque and drag on a surveyed (minimum-curvature) well path: hook loads pulling out, running in,
// rotating off and on bottom, and surface torque. Port of digitalmodel.well.drilling.torque_drag.soft_string_torque_drag
// (digitalmodel #9329; engine in #9331 with the dogleg limit of #9337), with the same element layout, order of
// arithmetic and refusals, plus local torque refinement.
// Method: Johancsik, Friesen and Dawson (1984), JPT 36(6), SPE-11380-PA, element by element
// from the bit:
//   w_b = w_air (1 - rho_mud / rho_steel)                       buoyancy-factor form, same mud inside and outside
//   axial weight of an element = w_b x dTVD on its minimum-curvature arc
//   N = |F_mean x (change of tangent, scaled to the element dogleg) + lateral buoyed weight|   (vector sum)
//   F_top = F_bottom + w_b dTVD +/- mu N   (+ pulling out, - running in, no axial friction rotating)
//   M_top = M_bottom + mu N r              (rotating; r = tool-joint OD / 2, or body OD / 2 without a tool joint)
// F_mean = (F_bottom + F_top) / 2 is solved by the engine's fixed-point iteration (100 passes, tolerance 1e-10).
// Survey intervals are split at stations, section boundaries and the casing shoe, then into elements no longer than
// max_element_length_m; tangents inside an interval are spherical interpolations of the station tangents.
const { RefusedInput } = require('./common');

const MAX_STATIONS = 500;
const MAX_SECTIONS = 20;
const MAX_INTERVAL_DOGLEG_DEG = 179.0;
// Elements per call: the engine runs four balances of every element.
const MAX_ELEMENTS = 20000;

const METHOD_REFERENCE = 'Johancsik, C.A., Friesen, D.B. and Dawson, R. (1984), Torque and Drag in Directional Wells - '
  + 'Prediction and Measurement, JPT 36(6), SPE-11380-PA (soft-string element balance)';

const LIMITS = [
  'Soft string: no bending stiffness, so contact forces in tight doglegs and through stiff BHA components are not '
    + 'represented.',
  'No buckling check: a string in compression (slack-off, weight on bit) is still treated as lying on the wall.',
  'No hydraulic (viscous) drag, no pressure-area effects, no travelling-block or top-drive weight in the hook load.',
  'Friction factors are caller inputs (calibrated or assumed); no default is supplied.',
  `A survey interval dogleg of at most ${MAX_INTERVAL_DOGLEG_DEG} deg (a conditioning choice of the engine, not a `
    + 'value from a standard): add intermediate survey stations for a sharper turn.',
];

const stationSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['measured_depth_m', 'inclination_deg', 'azimuth_deg'],
  properties: {
    measured_depth_m: { type: 'number', minimum: 0, maximum: 15000, description: '[m]' },
    inclination_deg: { type: 'number', minimum: 0, maximum: 180, description: '[deg]' },
    azimuth_deg: { type: 'number', minimum: -360, maximum: 720, description: '[deg]' },
  },
};

const sectionSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['length_m', 'weight_in_air_n_per_m', 'od_m'],
  properties: {
    length_m: { type: 'number', exclusiveMinimum: 0, maximum: 15000, description: '[m]' },
    weight_in_air_n_per_m: { type: 'number', minimum: 0, maximum: 20000, description: '[N/m]' },
    od_m: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: '[m]' },
    tool_joint_od_m: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: '[m]' },
  },
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['survey', 'sections', 'mud_density_kg_m3', 'friction_cased', 'friction_open', 'casing_shoe_md_m'],
  properties: {
    survey: { type: 'array', minItems: 2, maxItems: MAX_STATIONS, items: stationSchema },
    sections: { type: 'array', minItems: 1, maxItems: MAX_SECTIONS, items: sectionSchema },
    mud_density_kg_m3: { type: 'number', minimum: 0, maximum: 3000, description: '[kg/m3]' },
    friction_cased: { type: 'number', minimum: 0, maximum: 1, description: '[-]' },
    friction_open: { type: 'number', minimum: 0, maximum: 1, description: '[-]' },
    casing_shoe_md_m: { type: 'number', minimum: 0, maximum: 15000, description: '[m]' },
    bit_weight_kn: { type: 'number', minimum: 0, maximum: 2000, default: 0, description: 'compressive [kN]' },
    bit_torque_knm: { type: 'number', minimum: 0, maximum: 200, default: 0, description: '[kN.m]' },
    max_element_length_m: { type: 'number', minimum: 0.5, maximum: 100, default: 10, description: '[m]' },
    steel_density_kg_m3: { type: 'number', minimum: 1000, maximum: 20000, default: 7850, description: '[kg/m3]' },
  },
};

// ---------------------------------------------------------------------------------------------------------------
// Geometry (as the engine's _tangent, _angle, _slerp and _Path)
// ---------------------------------------------------------------------------------------------------------------

const rad = deg => deg * Math.PI / 180;

function tangent(incDeg, aziDeg) {
  const i = rad(incDeg);
  const a = rad(aziDeg);
  return [Math.sin(i) * Math.cos(a), Math.sin(i) * Math.sin(a), Math.cos(i)];
}

const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const angle = (u, v) => Math.acos(Math.max(-1.0, Math.min(1.0, dot(u, v))));
// The same angle without acos cancellation (any two non-zero finite vectors; result in [0, pi]). acos of a dot product
// rounded by 1.1e-16 errs by about 1.1e-16 / delta rad: 1.3% for a 0.5 m subarc / 32 of a 0.01 deg in 30 m build.
function elementAngle(u, v) {
  const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  return Math.atan2(Math.sqrt(dot(c, c)), dot(u, v));
}

function slerp(t1, t2, beta, s) {
  if (beta < 1.0e-12) {
    return [t1[0] + s * (t2[0] - t1[0]), t1[1] + s * (t2[1] - t1[1]), t1[2] + s * (t2[2] - t1[2])];
  }
  const sb = Math.sin(beta);
  const a = Math.sin((1.0 - s) * beta) / sb;
  const b = Math.sin(s * beta) / sb;
  return [a * t1[0] + b * t2[0], a * t1[1] + b * t2[1], a * t1[2] + b * t2[2]];
}

function makePath(survey) {
  const md = survey.map(s => s.measured_depth_m);
  const t = survey.map(s => tangent(s.inclination_deg, s.azimuth_deg));
  const beta = t.slice(0, -1).map((u, k) => angle(u, t[k + 1]));
  const interval = m => {
    for (let k = 0; k < md.length - 1; k += 1) if (m <= md[k + 1]) return k;
    return md.length - 2;
  };
  const tangentAt = (m, k) => slerp(t[k], t[k + 1], beta[k], (m - md[k]) / (md[k + 1] - md[k]));
  return { md, t, beta, interval, tangentAt };
}

function deltaTvd(ta, tb, length) {
  const beta = angle(ta, tb);
  const rf = beta < 1.0e-12 ? 1.0 : (2.0 / beta) * Math.tan(beta / 2.0);
  return 0.5 * length * (ta[2] + tb[2]) * rf;
}

// ---------------------------------------------------------------------------------------------------------------
// Input checks the schema cannot express (the engine's refusals)
// ---------------------------------------------------------------------------------------------------------------

function crossCheck(a) {
  const s = a.survey;
  if (s[0].measured_depth_m !== 0) return 'survey: must start at measured depth 0 (the string top)';
  for (let i = 1; i < s.length; i += 1) {
    if (!(s[i].measured_depth_m > s[i - 1].measured_depth_m)) return `survey: measured depths must increase (station ${i})`;
  }
  const bitMd = a.sections.reduce((sum, sec) => sum + sec.length_m, 0);
  const last = s[s.length - 1].measured_depth_m;
  if (bitMd > last * (1.0 + 1.0e-12)) {
    return `sections: string length ${bitMd.toFixed(3)} m exceeds the last survey depth ${last.toFixed(3)} m`;
  }
  const limit = rad(MAX_INTERVAL_DOGLEG_DEG);
  for (let k = 0; k < s.length - 1; k += 1) {
    const beta = angle(tangent(s[k].inclination_deg, s[k].azimuth_deg),
      tangent(s[k + 1].inclination_deg, s[k + 1].azimuth_deg));
    if (beta > limit) {
      return `survey: interval ${k} to ${k + 1} (measured depth ${s[k].measured_depth_m} to `
        + `${s[k + 1].measured_depth_m} m) has a dogleg of ${(beta * 180 / Math.PI).toFixed(3)} deg, over the `
        + `${MAX_INTERVAL_DOGLEG_DEG} deg limit: the minimum-curvature arc is undetermined near 180 deg; `
        + 'add intermediate survey stations';
    }
  }
  const maxLen = a.max_element_length_m === undefined ? 10 : a.max_element_length_m;
  if (bitMd / maxLen > MAX_ELEMENTS - a.survey.length - a.sections.length - 2) {
    return `max_element_length_m: more than ${MAX_ELEMENTS} elements; use a longer element`;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Elements and the balance (as the engine's _elements and _balance)
// ---------------------------------------------------------------------------------------------------------------

function elements(path, sections, bf, shoeMd, muCased, muOpen, maxLen) {
  const bitMd = sections.reduce((sum, sec) => sum + sec.length_m, 0);
  const bounds = [];
  let bottom = bitMd;
  sections.forEach((sec, i) => {
    // The top section ends at the surface (digitalmodel #9339): subtracting the lengths one by one can leave a
    // rounding residue (about 5e-15 m for 200 + 0.2157052) that no section covers.
    const top = i === sections.length - 1 ? 0.0 : Math.max(0.0, bottom - sec.length_m);
    bounds.push([top, bottom, sec]);
    bottom = top;
  });
  const breaks = new Set([0.0, bitMd]);
  for (const m of path.md) if (m > 0.0 && m < bitMd) breaks.add(m);
  for (const b of bounds) if (b[0] > 0.0 && b[0] < bitMd) breaks.add(b[0]);
  if (shoeMd > 0.0 && shoeMd < bitMd) breaks.add(shoeMd);
  const pts = [...breaks].sort((x, y) => x - y);
  const out = [];
  for (let p = 0; p < pts.length - 1; p += 1) {
    const a = pts[p];
    const b = pts[p + 1];
    const n = Math.max(1, Math.ceil((b - a) / maxLen - 1.0e-9));
    const mid = 0.5 * (a + b);
    const k = path.interval(mid);
    const sec = bounds.find(([top, bot]) => top <= mid && mid <= bot)[2];
    const mu = mid <= shoeMd ? muCased : muOpen;
    const od = sec.tool_joint_od_m !== undefined ? sec.tool_joint_od_m : sec.od_m;
    for (let j = 0; j < n; j += 1) {
      const top = a + (b - a) * j / n;
      const bot = a + (b - a) * (j + 1) / n;
      out.push({
        top, bot, ta: path.tangentAt(top, k), tb: path.tangentAt(bot, k),
        wb: sec.weight_in_air_n_per_m * bf, radius: 0.5 * od, mu,
      });
    }
  }
  return out;
}

const SIGN = { pull_out: 1.0, run_in: -1.0, rotate: 0.0 };

function balance(els, mode, bitForceN, bitTorqueNm, refine = true) {
  let f = bitForceN;
  let m = bitTorqueNm;
  const down = [0.0, 0.0, 1.0];
  const sign = SIGN[mode];
  for (let e = els.length - 1; e >= 0; e -= 1) {
    const el = els[e];
    const length = el.bot - el.top;
    const { ta, tb } = el;
    const weight = el.wb * length;
    const axialW = el.wb * deltaTvd(ta, tb, length);
    let tm = [ta[0] + tb[0], ta[1] + tb[1], ta[2] + tb[2]];
    const norm = Math.sqrt(dot(tm, tm));
    tm = [tm[0] / norm, tm[1] / norm, tm[2] / norm];
    const c = dot(down, tm);
    const wLat = [weight * (down[0] - c * tm[0]), weight * (down[1] - c * tm[1]), weight * (down[2] - c * tm[2])];
    let d = [tb[0] - ta[0], tb[1] - ta[1], tb[2] - ta[2]];
    const dn = Math.sqrt(dot(d, d));
    const delta = elementAngle(ta, tb);
    if (dn > 0.0) d = [d[0] * delta / dn, d[1] * delta / dn, d[2] * delta / dn];
    const normalAt = fTop => {
      const fm = 0.5 * (f + fTop);
      const lat = [fm * d[0] + wLat[0], fm * d[1] + wLat[1], fm * d[2] + wLat[2]];
      return Math.sqrt(dot(lat, lat));
    };
    let fTop = f + axialW;
    let converged = false;
    for (let it = 0; it < 100; it += 1) {
      const next = f + axialW + sign * el.mu * normalAt(fTop);
      if (Math.abs(next - fTop) <= 1.0e-10 * Math.max(1.0, Math.abs(next))) {
        fTop = next;
        converged = true;
        break;
      }
      fTop = next;
    }
    if (!converged) throw new RefusedInput('The element balance did not converge; reduce max_element_length_m');
    const normal = normalAt(fTop);
    if (mode === 'rotate') {
      let torque = el.mu * normal * el.radius;
      // On a curved element the wall load can pass through zero or turn (tension times curvature and the
      // lateral weight point different ways in a turning build), so the magnitude of the mean load understates
      // the mean magnitude. Sum friction on 32 subarcs and keep it when it differs by more than 0.1%.
      if (refine && el.mu > 0 && delta > 0.0) {
        const parts = 32;
        const subarcs = [];
        let top = el.top;
        let start = ta;
        for (let j = 1; j <= parts; j += 1) {
          const bot = el.top + length * (j / parts);
          const end = slerp(ta, tb, delta, j / parts);
          subarcs.push({ ...el, top, bot, ta: start, tb: end });
          top = bot;
          start = end;
        }
        const [, refined] = balance(subarcs, mode, f, 0, false);
        // Keep a margin inside the 1% convergence target for the rest of the string.
        if (Math.abs(torque - refined) > 0.001 * refined) torque = refined;
      }
      m += torque;
    }
    f = fTop;
  }
  return [f, m];
}

function compute(a) {
  const bf = 1.0 - a.mud_density_kg_m3 / (a.steel_density_kg_m3 === undefined ? 7850.0 : a.steel_density_kg_m3);
  const wob = a.bit_weight_kn === undefined ? 0.0 : a.bit_weight_kn;
  const tob = a.bit_torque_knm === undefined ? 0.0 : a.bit_torque_knm;
  const maxLen = a.max_element_length_m === undefined ? 10.0 : a.max_element_length_m;
  const path = makePath(a.survey);
  const els = elements(path, a.sections, bf, a.casing_shoe_md_m, a.friction_cased, a.friction_open, maxLen);
  const runs = {};
  for (const [name, mode, f0, m0] of [
    ['pull_out', 'pull_out', 0.0, 0.0],
    ['run_in', 'run_in', 0.0, 0.0],
    ['rotate_off_bottom', 'rotate', 0.0, 0.0],
    ['rotate_on_bottom', 'rotate', -wob * 1.0e3, tob * 1.0e3],
  ]) {
    const [f, m] = balance(els, mode, f0, m0);
    runs[name] = [f / 1.0e3, m / 1.0e3];
  }
  const bitDepth = a.sections.reduce((sum, sec) => sum + sec.length_m, 0);
  const buoyed = a.sections.reduce((sum, sec) => sum + sec.weight_in_air_n_per_m * sec.length_m, 0) * bf / 1.0e3;
  const warnings = [];
  if (runs.run_in[0] < 0) {
    warnings.push(`The hook load running in is ${runs.run_in[0].toFixed(1)} kN, below zero: the string will not slide `
      + 'down under its own weight with these friction factors; no buckling check is made.');
  }
  return {
    result: {
      hook_load_pull_out_kn: runs.pull_out[0],
      hook_load_run_in_kn: runs.run_in[0],
      hook_load_rotate_off_bottom_kn: runs.rotate_off_bottom[0],
      hook_load_rotate_on_bottom_kn: runs.rotate_on_bottom[0],
      surface_torque_off_bottom_knm: runs.rotate_off_bottom[1],
      surface_torque_on_bottom_knm: runs.rotate_on_bottom[1],
      buoyed_string_weight_kn: buoyed,
      buoyancy_factor: bf,
      bit_depth_m: bitDepth,
      element_count: els.length,
    },
    method: 'Soft-string force balance element by element from the bit on the minimum-curvature path: wall force from '
      + 'the buoyed lateral weight and the tension times the change of direction (vector sum); axial force '
      + 'F_top = F_bottom + w_b dTVD +/- mu N; rotating torque M_top = M_bottom + mu N r (Johancsik, Friesen and Dawson '
      + '1984, SPE-11380-PA).',
    references: [
      METHOD_REFERENCE,
      'digitalmodel well.drilling.torque_drag.soft_string_torque_drag (digitalmodel #9329, #9331 and #9337)',
    ],
    assumptions: [
      'Sections are listed from the bit upward; the bit is at the sum of their lengths.',
      'Buoyancy factor 1 - rho_mud / rho_steel, the same mud inside and outside; steel density 7,850 kg/m3 unless '
        + 'given (the engine\'s default, a typical carbon-steel value).',
      'Weight on bit is compressive at the bit for the rotating-on-bottom case only; the other cases have no load at '
        + 'the bit.',
      'The friction factor applies by element mid-depth: cased above the casing shoe, open hole below.',
    ],
    validity_range: [...LIMITS],
    warnings,
  };
}

// A made-up build-and-hold well: vertical to 500 m, build at 3 deg/30 m to 45 deg, hold to 2,500 m; 9 5/8-in
// casing shoe at 1,200 m; 2,300 m of 5-in drill pipe over 200 m of heavier pipe; 1,200 kg/m3 mud.
const EXAMPLE = {
  survey: [
    { measured_depth_m: 0, inclination_deg: 0, azimuth_deg: 0 },
    { measured_depth_m: 500, inclination_deg: 0, azimuth_deg: 0 },
    { measured_depth_m: 950, inclination_deg: 45, azimuth_deg: 90 },
    { measured_depth_m: 2500, inclination_deg: 45, azimuth_deg: 90 },
  ],
  sections: [
    { length_m: 200, weight_in_air_n_per_m: 730, od_m: 0.127, tool_joint_od_m: 0.1683 },
    { length_m: 2300, weight_in_air_n_per_m: 284.7, od_m: 0.127, tool_joint_od_m: 0.1683 },
  ],
  mud_density_kg_m3: 1200,
  friction_cased: 0.2,
  friction_open: 0.3,
  casing_shoe_md_m: 1200,
  bit_weight_kn: 100,
  bit_torque_knm: 5,
};

module.exports = {
  name: 'soft_string_torque_drag',
  title: 'Soft-string torque and drag on a surveyed well',
  description: 'Hook loads pulling out, running in, rotating; surface torque on a surveyed well path. Soft string.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.well.drilling.torque_drag.soft_string_torque_drag'],
  source: 'mcp-server/tools/soft-string-torque-drag.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand checks for digitalmodel #9329 assume zero weight and torque on the bit. '
        + 'In a vertical well every hook load equals the buoyed weight and the torque is zero. In a straight 30 deg open hole '
        + 'the hook load is w L (cos 30 +/- mu sin 30), with + for pull-out and - for run-in. When rotating, the hook load '
        + 'is w L cos 30 and the torque is mu w L sin 30 r. The golden cases were generated from digitalmodel '
        + 'well.drilling.torque_drag (main d433f5e4), so they are not an independent check. No published worked example of '
        + 'SPE-11380-PA is pinned.',
    },
    known_limits: [
      'The side force includes the effect of tension acting through curvature. The model omits additional contact force '
        + 'from bending stiffness, which can increase drag and torque in a tight dogleg or with a stiff BHA.',
      'No buckling check: a string in compression (slack-off, weight on bit) is still taken to lie on the wall, so the '
        + 'extra contact force of a buckled string is missing from the run-in drag.',
      'No hydraulic (viscous) drag: pulling out, the real hook load is higher than this result; running in, it is lower.',
      'No travelling-block or top-drive weight and no pressure-area effect: a weight indicator reads the block weight on top of this hook load.',
      'Friction factors are caller inputs with no default; the result is only as good as their calibration.',
    ],
  },
  catalog: {
    label: { text: 'soft-string torque and drag', intro: 'find hook loads and surface torque on a surveyed well path' },
    page: {
      summary: 'Hook load when pulling out, running in, rotating off bottom and rotating on bottom, and the surface '
        + 'torque, for a drill string, casing or landing string on a surveyed (minimum-curvature) well path. Soft-string '
        + 'element balance from the bit with separate cased and open-hole friction factors. No string stiffness, no '
        + 'buckling check and no hydraulic drag.',
      basis: 'Johancsik, Friesen and Dawson (1984), SPE-11380-PA, as implemented by digitalmodel',
      example: 'A well is vertical to 500 m, reaches 45 deg inclination at azimuth 90 deg by 950 m and holds to '
        + '2,500 m; the casing shoe is at 1,200 m. From the bit up, the string is 200 m of 730 N/m pipe and '
        + '2,300 m of 284.7 N/m drill pipe, both 0.127 m OD with 0.1683 m tool joints, in 1,200 kg/m3 mud; '
        + 'friction 0.2 cased and 0.3 open hole. Give the hook loads and the surface torque, rotating on '
        + 'bottom with 100 kN and 5 kN.m at the bit.',
    },
  },
};
