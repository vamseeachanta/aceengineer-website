'use strict';

// Static screen of one top-tensioned riser (TTR) on a TLP or spar: submerged weight, effective tension,
// tension factor, geometric stroke and the lateral beam response under offset and current.
// Port of digitalmodel.subsea.riser.ttr_screening.screen_ttr with its beam solvers
// digitalmodel.drilling_riser.riser_response._solve_varying_tension (pinned wellhead end) and
// digitalmodel.drilling_riser.riser_response_base_spring.solve_static_response_base_spring (stress joint as a
// rotational spring). The finite-difference elimination below follows those functions operation by operation.
const { RefusedInput, EDITION_NOT_ESTABLISHED } = require('./common');
const { below, exceeds } = require('../limits');

// ttr_screening.STANDARD_GRAVITY: standard acceleration of gravity [m/s2], 3rd CGPM (1901).
const STANDARD_GRAVITY = 9.80665;
// riser_response: finite-difference interval bounds and the small-angle limit [deg].
const FD_MIN_INTERVALS = 400;
const FD_MAX_INTERVALS = 20000;
const SMALL_ANGLE_LIMIT_DEG = 10;

// ttr_screening.NOT_ESTABLISHED and BASE_SPRING_NOT_ESTABLISHED, word for word.
const NOT_ESTABLISHED = [
  'Elastic stretch change under offset is not established; total stroke demand is not reported.',
  'Clamped stress joint at the wellhead is not established; both ends are pinned.',
  'Pressure end-cap and hoop stress and von Mises utilisation are not established.',
  'Dynamic tensioner response is not established.',
  'Keel-joint contact is not established.',
  'VIV and fatigue are not established.',
];
const BASE_SPRING_NOT_ESTABLISHED = [
  NOT_ESTABLISHED[0],
  'The stress-joint taper is not modelled: the wellhead end is a rotational spring of '
    + 'caller-supplied stiffness under one uniform EI; stress-joint section stresses are not reported.',
  ...NOT_ESTABLISHED.slice(2),
];

// Upper limits checked in crossCheck instead of the schema, which keeps the tools/list entry under 1,300 characters.
// Compared with limits.js exceeds, as the schema maximum was: a value within 1e-9 (relative) of its limit is at it.
// The arguments reach crossCheck only after validate.js, so each is absent or a finite number.
const UPPER_LIMITS = { steel_kg_m3: [20000, 'kg/m3'], top_tension_n: [1e9, 'N'], tf: [10, ''], base_k_nm_rad: [1e12, 'N.m/rad'] };

// Tool limits stated in validity_range: the shortest riser [m] and the largest tension factor, from tf or top_tension_n.
const MIN_LENGTH_M = 10;
const MAX_TF = UPPER_LIMITS.tf[0];

const diameter = (max, description) => ({ type: 'number', maximum: max, description });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['length_m', 'od_m', 'wt_m', 'steel_kg_m3', 'e_gpa',
    'fluid_kg_m3', 'sea_kg_m3', 'offset_m', 'current_n_m',
    'tf_min', 'stroke_cap_m'],
  properties: {
    length_m: { type: 'number', maximum: 4000, description: '[m]' },
    od_m: diameter(1.5, '[m]'),
    wt_m: diameter(0.2, '[m]'),
    inner: {
      type: 'array',
      items: { type: 'object', properties: { od_m: { type: 'number', description: '[m]' }, wt_m: { type: 'number', description: '[m]' } } },
    },
    steel_kg_m3: { type: 'number', description: '[kg/m3]' },
    e_gpa: { type: 'number', maximum: 1000, description: '[GPa]' },
    fluid_kg_m3: { type: 'number', maximum: 3000, description: '[kg/m3]' },
    sea_kg_m3: { type: 'number', maximum: 1100, description: '[kg/m3]' },
    offset_m: { type: 'number', maximum: 400, description: '[m]' },
    current_n_m: { type: 'number', maximum: 5000, description: '[N/m]' },
    tf_min: { type: 'number', description: '[-]' },
    stroke_cap_m: { type: 'number', description: '[m]' },
    top_tension_n: { type: 'number', description: '[N]' },
    tf: { type: 'number', description: '[-]' },
    base_k_nm_rad: { type: 'number', description: '[N.m/rad]' },
  },
};

const plain = value => Number(value.toPrecision(6)).toLocaleString('en-US', { maximumFractionDigits: 6 });
// A force of 10 kN or more in whole newtons, so that refusal text adds up: 1,500,000 - 1,714,356 = -214,356.
const newtons = value => (Math.abs(value) >= 1e4 ? Math.round(value).toLocaleString('en-US') : plain(value));

function crossCheck(args) {
  for (const [name, [limit, unit]] of Object.entries(UPPER_LIMITS)) {
    if (args[name] !== undefined && exceeds(args[name], limit)) {
      const u = unit ? ` ${unit}` : '';
      return `${name}: must be at most ${limit}${u}, received ${args[name]}${u}. Enter a value at most ${limit}${u}.`;
    }
  }
  if ((args.top_tension_n === undefined) === (args.tf === undefined)) {
    return 'top_tension_n: give exactly one of top_tension_n or tf';
  }
  const positive = ['length_m', 'od_m', 'wt_m', 'steel_kg_m3', 'e_gpa', 'sea_kg_m3', 'stroke_cap_m', 'top_tension_n']
    .find(k => args[k] !== undefined && !(args[k] > 0));
  if (positive) return `${positive}: must be positive`;
  if (below(args.length_m, MIN_LENGTH_M)) {
    return `length_m: must be at least ${MIN_LENGTH_M} m, received ${args.length_m} m. Enter a riser length of ${MIN_LENGTH_M} to 4,000 m.`;
  }
  if (args.fluid_kg_m3 < 0) return 'fluid_kg_m3: must be at least 0';
  if (args.base_k_nm_rad < 0) return 'base_k_nm_rad: must be at least 0 (0 is the pinned end)';
  if (!(args.tf_min >= 1 && args.tf_min <= 5)) return 'tf_min: a minimum tension factor is between 1 and 5';
  if (args.stroke_cap_m > 50) return 'stroke_cap_m: must be at most 50 m';
  if (args.tf !== undefined && !(args.tf > 1)) {
    return 'tf: must be above 1, so that the base effective tension is positive';
  }
  const strings = args.inner || [];
  if (strings.length > 6) return 'inner: at most 6 inner strings';
  for (const s of strings) {
    const keys = Object.keys(s);
    if (keys.some(k => k !== 'od_m' && k !== 'wt_m') || ![s.od_m, s.wt_m].every(v => Number.isFinite(v) && v > 0)) {
      return 'inner: each inner string is { od_m, wt_m } with both positive, in m';
    }
  }
  return null;
}

// ttr_screening._annulus_area.
function annulusArea(od, wall, name) {
  if (od <= 0 || wall <= 0 || 2 * wall >= od) {
    throw new RefusedInput(`${name}: the wall thickness ${plain(wall)} m must be positive and below half of the `
      + `outer diameter ${plain(od)} m`);
  }
  return Math.PI / 4 * (od ** 2 - (od - 2 * wall) ** 2);
}

// ttr_screening.submerged_weight_n_per_m.
function submergedWeight(args, strings) {
  const od = args.od_m;
  const bore = od - 2 * args.wt_m;
  const outerSteel = annulusArea(od, args.wt_m, 'wt_m');
  let innerSteel = 0;
  for (const s of strings) {
    if (s.od_m >= bore) {
      throw new RefusedInput(`inner: an inner string of ${plain(s.od_m)} m outer diameter does not `
        + `fit the ${plain(bore)} m bore of the outer casing`);
    }
    innerSteel += annulusArea(s.od_m, s.wt_m, 'inner');
  }
  const contents = Math.PI / 4 * bore ** 2 - innerSteel;
  const displaced = Math.PI / 4 * od ** 2;
  const mass = args.steel_kg_m3 * (outerSteel + innerSteel) + args.fluid_kg_m3 * contents;
  return STANDARD_GRAVITY * (mass - args.sea_kg_m3 * displaced);
}

// Block-tridiagonal elimination of riser_response._fd_basis (pinned, unit offset or unit load) and
// riser_response_base_spring._fd_base_curvature_basis (unit base curvature). Returns [y, u].
function fdBasis(L, tb, q, EI, n, X, w, baseCurvature) {
  const h = L / n;
  const a = h * h / EI;
  const c = q * h ** 3 / (2 * EI);
  const rhsU = w * h ** 4 / EI;
  const v0 = baseCurvature ? h * h : 0;
  const inverses = new Array(n);
  const rights = new Array(n);
  let p11 = 0; let p12 = 0; let p21 = 0; let p22 = 0; let e1 = 0; let e2 = 0;
  for (let i = 1; i < n; i += 1) {
    const t = tb + q * (i * h);
    let b11 = -2; let b12 = -1; let b21 = 0; let b22 = -(2 + t * a);
    let d1 = 0; let d2 = rhsU;
    if (baseCurvature && i === 1) d2 -= v0;
    if (!baseCurvature && i === n - 1) {
      d1 -= X;
      d2 += c * X;
    }
    if (i > 1) {
      const m21 = c * p11 + p21; const m22 = c * p12 + p22;
      b11 -= p11 - c * p12;
      b12 -= p12;
      b21 -= m21 - c * m22;
      b22 -= m22;
      d1 -= p11 * e1 + p12 * e2;
      d2 -= m21 * e1 + m22 * e2;
    }
    const det = b11 * b22 - b12 * b21;
    p11 = b22 / det; p12 = -b12 / det; p21 = -b21 / det; p22 = b11 / det;
    e1 = d1; e2 = d2;
    inverses[i - 1] = [p11, p12, p21, p22];
    rights[i - 1] = [d1, d2];
  }
  const y = new Float64Array(n + 1);
  const v = new Float64Array(n + 1);
  y[n] = baseCurvature ? 0 : X;
  v[0] = v0;
  let ny = y[n]; let nv = 0;
  for (let i = n - 1; i > 0; i -= 1) {
    const [i11, i12, i21, i22] = inverses[i - 1];
    let [d1, d2] = rights[i - 1];
    if (i < n - 1) {
      d1 -= ny;
      d2 -= nv - c * ny;
    }
    ny = i11 * d1 + i12 * d2;
    nv = i21 * d1 + i22 * d2;
    y[i] = ny; v[i] = nv;
  }
  const u = v.map(value => value / (h * h));
  return [y, u];
}

// riser_response_base_spring._fd_slopes_shear (the same formulas close riser_response._fd_solve).
function slopesShear(y, u, h, EI, tb) {
  const m = y.length - 1;
  const lower = (y[1] - y[0]) / h - h * (2 * u[0] + u[1]) / 6;
  const upper = (y[m] - y[m - 1]) / h + h * (2 * u[m] + u[m - 1]) / 6;
  const shear = EI * (-3 * u[0] + 4 * u[1] - u[2]) / (2 * h) - tb * lower;
  return [lower, upper, shear];
}

// riser_response._fd_solve, and with kTheta riser_response_base_spring._fd_solve_base_spring.
function fdSolve(L, X, tb, q, EI, w, n, kTheta) {
  const h = L / n;
  const [yX, uX] = fdBasis(L, tb, q, EI, n, 1, 0, false);
  const [yW, uW] = fdBasis(L, tb, q, EI, n, 0, 1, false);
  let y = yX.map((value, i) => X * value + w * yW[i]);
  let u = uX.map((value, i) => X * value + w * uW[i]);
  let baseMoment = 0;
  if (kTheta !== null) {
    const [lowerP] = slopesShear(y, u, h, EI, tb);
    const [yM, uM] = fdBasis(L, tb, q, EI, n, 0, 0, true);
    const [lowerM] = slopesShear(yM, uM, h, EI, tb);
    const amp = kTheta * lowerP / (EI - kTheta * lowerM);
    y = y.map((value, i) => value + amp * yM[i]);
    u = u.map((value, i) => value + amp * uM[i]);
    baseMoment = EI * amp;
  }
  const [lower, upper, shear] = slopesShear(y, u, h, EI, tb);
  return { u, h, lower, upper, shear, baseMoment };
}

// riser_response._solve_varying_tension and solve_static_response_base_spring: spacings h and h/2,
// Richardson extrapolation (4 f(h/2) - f(h)) / 3 of the end angles, shear and base moment.
function beamResponse(L, X, tt, tb, EI, w, kTheta) {
  const q = (tt - tb) / L;
  const n = Math.trunc(Math.min(Math.max(Math.ceil(5 * Math.sqrt(tt / EI) * L), FD_MIN_INTERVALS), FD_MAX_INTERVALS));
  const coarse = fdSolve(L, X, tb, q, EI, w, n, kTheta);
  const fine = fdSolve(L, X, tb, q, EI, w, 2 * n, kTheta);
  const extrapolate = key => (4 * fine[key] - coarse[key]) / 3;
  let peak = 0;
  let peakAbs = -1;
  fine.u.forEach((value, i) => {
    const moment = Math.abs(EI * value);
    if (moment > peakAbs) { peakAbs = moment; peak = i; }
  });
  return {
    intervals: n,
    angleLower: extrapolate('lower'),
    angleUpper: extrapolate('upper'),
    shearLower: Math.abs(extrapolate('shear')),
    peakMoment: EI * fine.u[peak],
    peakLocation: peak * fine.h,
    baseMoment: kTheta === null ? 0 : extrapolate('baseMoment'),
  };
}

function compute(args) {
  const strings = args.inner || [];
  const L = args.length_m;
  const ws = submergedWeight(args, strings);
  if (!(ws > 0)) {
    throw new RefusedInput(`steel_kg_m3: the submerged weight is ${plain(ws)} N/m: the riser floats, so a tension factor has no meaning. `
      + 'Check steel_kg_m3, fluid_kg_m3 and sea_kg_m3 (kg/m3) and wt_m (m)');
  }
  const total = ws * L;
  const tTop = args.top_tension_n !== undefined ? args.top_tension_n : args.tf * total;
  const tBase = tTop - total;
  if (!(tBase > 0)) {
    throw new RefusedInput(`top_tension_n: the base effective tension is ${plain(tBase)} N: the top tension `
      + `${newtons(tTop)} N does not carry the ${newtons(total)} N submerged weight of the riser`);
  }
  // A factor computed from top_tension_n is held to the same limit as the tf input. This also keeps the screen away
  // from the near-neutral riser, where digitalmodel switches to its constant-tension closed form.
  if (exceeds(tTop / total, MAX_TF)) {
    throw new RefusedInput(`top_tension_n: the tension factor ${plain(tTop / total)} is above the tool limit of ${MAX_TF}: the top `
      + `tension ${newtons(tTop)} N is more than ${MAX_TF} times the ${newtons(total)} N submerged weight. Enter a top tension `
      + (MAX_TF * total >= 1e4 ? `of at most ${Math.floor(MAX_TF * total).toLocaleString('en-US')} N` // rounded down: accepted
        : `of at most ${MAX_TF} times the submerged weight`));
  }
  const od = args.od_m;
  const bore = od - 2 * args.wt_m;
  const ei = args.e_gpa * 1e9 * Math.PI / 64 * (od ** 4 - bore ** 4);
  const spring = args.base_k_nm_rad;
  const kTheta = spring === undefined ? null : spring;
  const beam = beamResponse(L, args.offset_m, tTop, tBase, ei, args.current_n_m, kTheta);
  const x = args.offset_m;
  const stroke = x * x / (Math.hypot(L, x) + L);
  const tf = tTop / total;
  const toDeg = rad => rad * 180 / Math.PI;
  const largestAngle = Math.max(Math.abs(toDeg(beam.angleLower)), Math.abs(toDeg(beam.angleUpper)));
  if (![tTop, beam.angleLower, beam.angleUpper, beam.peakMoment, beam.baseMoment].every(Number.isFinite)) {
    throw new RefusedInput('The beam response falls outside the numeric range of this screen');
  }

  const warnings = [];
  if (largestAngle > SMALL_ANGLE_LIMIT_DEG) {
    warnings.push(`An end angle of ${plain(largestAngle)} deg is above the ${SMALL_ANGLE_LIMIT_DEG} deg small-angle limit; `
      + 'the linear beam is not valid there and the angles and moments are not a valid result.');
  }
  if (below(tf, args.tf_min)) {
    warnings.push(`The tension factor ${plain(tf)} is below the minimum ${plain(args.tf_min)} you gave.`);
  }
  if (exceeds(stroke, args.stroke_cap_m)) {
    warnings.push(`The geometric stroke ${plain(stroke)} m is above the stroke capacity ${plain(args.stroke_cap_m)} m.`);
  }

  return {
    result: {
      submerged_weight_n_per_m: ws,
      total_submerged_weight_n: total,
      top_tension_n: tTop,
      base_tension_n: tBase,
      tension_factor: tf,
      tf_min: args.tf_min,
      tension_factor_over_minimum: tf / args.tf_min,
      geometric_stroke_m: stroke,
      stroke_cap_m: args.stroke_cap_m,
      geometric_stroke_ratio: stroke / args.stroke_cap_m,
      bending_stiffness_nm2: ei,
      wellhead_end: kTheta === null ? 'pinned' : 'rotational spring',
      base_k_nm_rad: kTheta === null ? 0 : kTheta,
      base_moment_nm: beam.baseMoment,
      angle_lower_rad: beam.angleLower,
      angle_upper_rad: beam.angleUpper,
      angle_lower_deg: toDeg(beam.angleLower),
      angle_upper_deg: toDeg(beam.angleUpper),
      shear_lower_n: beam.shearLower,
      max_bending_moment_nm: Math.abs(beam.peakMoment),
      peak_location_m: beam.peakLocation,
      small_angle_exceeded: largestAngle > SMALL_ANGLE_LIMIT_DEG,
      fd_intervals: beam.intervals,
      not_established: kTheta === null ? NOT_ESTABLISHED : BASE_SPRING_NOT_ESTABLISHED,
    },
    method: 'Submerged weight w_s by Archimedes: steel and contents in air less the seawater displaced by the outer diameter. '
      + 'Effective tension T(z) = T_base + w_s z from the wellhead, tension factor TF = T_top / (w_s L), geometric stroke '
      + 'X^2 / (hypot(L, X) + L). Lateral response: tensioned beam EI y\'\'\'\' - (T y\')\' = w with T varying linearly, '
      + 'central finite differences at spacings h and h/2 with Richardson extrapolation; the upper end is pinned and the '
      + 'wellhead end is pinned or a rotational spring EI y\'\'(0) = k y\'(0).',
    references: [
      'API STD 2RD, method basis as named in digitalmodel subsea.riser.ttr_screening; no clause is cited',
      'Tensioned beam-column riser mechanics (Sparks, Fundamentals of Marine Riser Mechanics), as in digitalmodel drilling_riser.riser_response',
    ],
    citations: [
      {
        code_id: 'api-std-2rd', publisher: 'API', revision: 'not established', section: 'method basis, no clause',
        note: 'digitalmodel names API STD 2RD as the method basis of the TTR screen. The minimum tension factor and the '
          + 'stroke capacity are the user\'s inputs; no value of the standard is held.',
      },
    ],
    assumptions: [
      'One uniform outer casing carries the bending stiffness; inner strings add weight only. All non-steel area inside the '
        + 'outer casing holds one contents density.',
      kTheta === null
        ? 'Both ends are pinned (no stress joint).'
        : `The wellhead end is a rotational spring of ${plain(kTheta)} N.m/rad given by the user, under one uniform EI.`,
      'The current load is uniform over the length. The small-angle beam takes tan(theta) = theta.',
      `The tension factor criterion ${plain(args.tf_min)} and the stroke capacity `
        + `${plain(args.stroke_cap_m)} m are the user's inputs.`,
    ],
    validity_range: [
      'A static screen of one top-tensioned riser: no dynamic tensioner response, keel-joint contact, VIV or fatigue; the '
        + 'stroke is the geometric component only, without elastic stretch. It approves no design.',
      'Tool limits: length 10 to 4,000 m, outer diameter to 1.5 m, offset to 400 m, current load to 5,000 N/m, '
        + 'tension factor above 1 to 10, from tf or top_tension_n; end angles above 10 deg are answered with a warning.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'steel_kg_m3', unit: 'kg/m3', low: 7700, high: 8100,
    basis: 'carbon and low-alloy steels are about 7,850 kg/m3',
    hint: 'A density in t/m3 or g/cm3 must be multiplied by 1,000.',
  },
  {
    field: 'e_gpa', unit: 'GPa', low: 190, high: 220,
    basis: 'steel is about 207 GPa',
    hint: 'A modulus in Pa must be divided by 1e9; in MPa by 1,000.',
  },
];

// Invented riser after the digitalmodel test: 1,500 m of 0.273 m x 0.0202 m casing with one tubing string,
// oil contents, 30 m offset, 50 N/m current, tension factor 1.4.
const EXAMPLE = {
  length_m: 1500,
  od_m: 0.27305,
  wt_m: 0.020244,
  inner: [{ od_m: 0.1143, wt_m: 0.00688 }],
  steel_kg_m3: 7850,
  e_gpa: 207,
  fluid_kg_m3: 800,
  sea_kg_m3: 1025,
  offset_m: 30,
  current_n_m: 50,
  tf_min: 1.3,
  stroke_cap_m: 7.5,
  tf: 1.4,
};

module.exports = {
  name: 'ttr_static_screen',
  listTitle: 'TTR',
  listDescription: 'Tension factor, stroke, end angles. API STD 2RD basis. No VIV or fatigue.',
  title: 'TTR static screen',
  description: 'TTR screen: tension factor, stroke, end angles. API STD 2RD basis. No VIV or fatigue.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: [
    'digitalmodel.subsea.riser.ttr_screening.screen_ttr',
    'digitalmodel.drilling_riser.riser_response.solve_static_response',
    'digitalmodel.drilling_riser.riser_response_base_spring.solve_static_response_base_spring',
  ],
  source: 'mcp-server/tools/ttr-static-screen.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'digitalmodel subsea.riser.ttr_screening.screen_ttr (within 1e-9 relative on every compared value of the '
        + 'website parity file), and a hand check of the tool example (1,500 m TTR, 0.27305 m x 0.020244 m casing with a '
        + '0.1143 m x 0.00688 m inner string): w_s = g (7850 A_steel + 800 A_contents - 1025 A_displaced) = 1142.904 N/m with '
        + 'g = 9.80665 m/s2; top tension 1.4 w_s L = 2,400,098.086 N; base tension 0.4 w_s L = 685,742.310 N; geometric '
        + 'stroke 30^2 / (hypot(1500, 30) + 1500) = 0.29997 m; EI of the outer casing 26,758,677.967 N m2.',
    },
    known_limits: [
      'Hand calculation and engine parity only: no published TTR worked example or field measurement is compared.',
      'Static screen: no tensioner dynamics, keel-joint contact, VIV or fatigue.',
      'The stroke is the geometric part only; elastic stretch is left out, so the stroke demand can be understated.',
      'One uniform EI from the outer casing; inner strings add weight but no stiffness, and the current load is uniform over the length.',
      'Small-angle beam (tan theta = theta); end angles above 10 deg are answered with a warning, not refused.',
    ],
  },
  // digitalmodel names API STD 2RD as the method basis without an edition or clause.
  editionBasis: EDITION_NOT_ESTABLISHED,
  example: EXAMPLE,
  catalog: {
    label: { text: 'top-tensioned riser screen', intro: 'screen a top-tensioned riser on a TLP or spar' },
    page: {
      summary: 'Static screen of one top-tensioned production riser: submerged weight, top and base effective tension, '
        + 'tension factor against your minimum, geometric stroke against your capacity, and the flex-joint angles, shear and '
        + 'peak bending moment under offset and uniform current, with an optional stress-joint spring at the wellhead. '
        + 'No dynamics, VIV or fatigue.',
      basis: 'API STD 2RD method basis and the tensioned beam-column riser model, as implemented by digitalmodel',
      example: 'An invented 1,500 m TTR of 0.273 m x 0.0202 m steel casing with a 0.114 m tubing string, oil inside, sits at a '
        + 'tension factor of 1.4 with the host 30 m off and 50 N/m of current. Give the tension factor, stroke and end angles.',
    },
  },
};
