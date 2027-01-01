'use strict';

// Roll of a damaged ship or barge in a regular beam or oblique wave, with the moving floodwater as one slack
// surface (screening). Port of digitalmodel.naval_architecture.damaged_ship_roll.damaged_ship_roll (digitalmodel
// #9478, engine #9484 as repaired by #9504), GM-only branch: damaged GM with an independently verified 10 % linear
// limit, and damping as a fraction of critical. The engine's GZ-table, lost-buoyancy and damping-component inputs, and
// its time integration, are not in this tool; where the GM-only bound cannot hold it refuses, as the engine does.
//   encounter frequency   we = w - (w^2 / g) V cos(mu)                                  (seakeeping.encounter_frequency)
//   natural period        Tn = 2 pi k / sqrt(g GM)
//   floodwater            i = rho L B^3 / 12 (EN400 4.8.3.1); sloshing f = sqrt(g k tanh(k h)) / 2 pi, k = pi / B
//                         gain H = 1 / (1 - r^2 + 2 i zeta r), r = we Ts / 2 pi; excess = mu g i (H - 1)
//   wave moment           M = r C (w^2 H_w / 2g) sin(mu), C = m g GM, with the effective wave slope r of JMSE 14 (2026)
//                         1829 eq. 19 taken as 1 (assumed) and sin(mu) the assumed oblique projection
//   roll                  Theta = M / (C + K - I we^2 + i we (B + B_tank)), K = -Re(excess), B_tank = -Im(excess) / we;
//                         |Theta| = |M| / sqrt((C + K - I we^2)^2 + (we (B + B_tank))^2), the engine's derivation (#9504),
//                         not JMSE eqs. 9-10, whose denominator omits the square on the real term
//   GM-only bound         largest |Theta| over restoring 0.9 C to 1.1 C, resonance included, times 1 / (1 - s), with s the
//                         bound on mean heel and higher harmonics (refused at s >= 0.5); refused when the energy bound
//                         pi / sqrt(2) x M / (we (B + B_tank)) on the roll span reaches the linear limit
// g = 9.81 m/s2 (the engine's constant). The static floodwater term is already in the damaged GM.

const { RefusedInput } = require('./common');

const G = 9.81;
const DEG = 180 / Math.PI;

const LIMITS = [
  'One roll degree of freedom about a symmetric, upright damaged equilibrium in a regular deep-water wave; no '
    + 'progressive flooding or flow through the breach.',
  'The damaged GM must already include the static free surface. The effective inertia includes the added inertia; '
    + 'the damping excludes the moving floodwater.',
  'Floodwater is one rectangular slack surface with an assumed single-mode response; the encounter frequency must be '
    + 'below 0.8 of its sloshing frequency. Roll is limited to 15 deg and to a wall rise of 20 % of the flooded depth.',
  'GM-only bound: the roll over restoring 0.9 to 1.1 x GM, with the harmonic allowance, must stay within the verified '
    + '10 % linear limit of GZ, and near resonance the energy bound on the roll span must stay below it; otherwise the '
    + 'tool refuses and the damaged GZ curve must go to the engine. Without a GZ curve or limit_angle_deg the range of '
    + 'stability is not established.',
];

// Shared field objects: tools/list shows each once.
const frac = { type: 'number', exclusiveMinimum: 0, maximum: 1, description: '[-]' };
const angle = { type: 'number', exclusiveMinimum: 0, maximum: 180, description: '[deg]' };
const pos = (max, unit) => ({ type: 'number', exclusiveMinimum: 0, maximum: max, description: `[${unit}]` });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['displacement_t', 'damping_ratio', 'wave_height_m', 'wave_period_s', 'heading_deg', 'speed_m_s',
    'floodwater', 'damaged_gm_m', 'linear_limit_deg'],
  properties: {
    displacement_t: pos(10000000, 't'),
    damping_ratio: frac,
    effective_radius_m: pos(200, 'm'),
    effective_inertia_kg_m2: pos(1e15, 'kg m2'),
    wave_height_m: { type: 'number', minimum: 0, maximum: 40, description: '[m]' },
    wave_period_s: pos(60, 's'),
    heading_deg: { type: 'number', minimum: 0, maximum: 180, description: '0 following, 180 head [deg]' },
    speed_m_s: { type: 'number', minimum: 0, maximum: 30, description: '[m/s]' },
    floodwater: {
      type: 'object',
      additionalProperties: false,
      required: ['length_m', 'breadth_m', 'depth_m', 'permeability', 'density_kg_m3', 'slosh_damping_ratio'],
      properties: {
        length_m: pos(500, 'm'),
        breadth_m: pos(200, 'm'),
        depth_m: pos(100, 'm'),
        permeability: frac,
        density_kg_m3: pos(3000, 'kg/m3'),
        slosh_damping_ratio: frac,
      },
    },
    damaged_gm_m: pos(100, 'm'),
    linear_limit_deg: angle,
    limit_angle_deg: angle,
  },
};

function crossCheck(a) {
  if ((a.effective_inertia_kg_m2 === undefined) === (a.effective_radius_m === undefined)) {
    return 'effective_radius_m: supply exactly one effective inertia or radius';
  }
  return null;
}

// common.limits.within_limit and strictly_below: equality judged to 1e-9 relative.
const isClose = (x, y) => Math.abs(x - y) <= 1e-9 * Math.max(Math.abs(x), Math.abs(y));
const withinLimit = (value, limit) => value <= limit || isClose(value, limit);
const strictlyBelow = (value, limit) => Number.isFinite(value) && Number.isFinite(limit) && !withinLimit(limit, value);

const cdiv = ([ar, ai], [br, bi]) => {
  const d = br * br + bi * bi;
  return [(ar * br + ai * bi) / d, (ai * br - ar * bi) / d];
};
const cabs = ([re, im]) => Math.hypot(re, im);

/** damaged_ship_roll._flood_response: sloshing period, gain and the excess torque per radian. */
function floodResponse(w, omega) {
  const moment = w.density_kg_m3 * w.length_m * w.breadth_m ** 3 / 12;
  const k = Math.PI / w.breadth_m;
  const frequency = 1 / (2 * Math.PI / Math.sqrt(G * k * Math.tanh(k * w.depth_m)));
  const period = 1 / frequency;
  const r = omega * period / (2 * Math.PI);
  if (!strictlyBelow(r, 0.8)) throw new RefusedInput('floodwater: encounter frequency must be below 0.8 of sloshing frequency; give a narrower or deeper floodwater surface or a longer wave_period_s');
  const gain = cdiv([1, 0], [1 - r * r, 2 * w.slosh_damping_ratio * r]);
  const scale = w.permeability * G * moment;
  return { period, gain, excess: [scale * (gain[0] - 1), scale * gain[1]] };
}

// damaged_ship_roll.BAND, SPAN_PER_RESONANT and HARMONIC_LIMIT.
const BAND = [0.9, 1.1];
const SPAN_PER_RESONANT = Math.PI / Math.sqrt(2);
const HARMONIC_LIMIT = 0.5;

/** damaged_ship_roll._governing_limit: the smallest of 15 deg, limit_angle_deg and the wall-rise limit [rad]. */
function governingLimit(end, wallLimit) {
  const limits = [[15 * Math.PI / 180, 'the assumed 15 deg small-motion limit']];
  if (end !== null) limits.push([end * Math.PI / 180, `limit_angle_deg ${end.toFixed(3)} deg`]);
  limits.push([wallLimit, `the assumed wall-rise limit ${(wallLimit * DEG).toFixed(3)} deg at 20% of floodwater depth`]);
  const [bound, limitName] = limits.reduce((m, x) => (x[0] < m[0] ? x : m));
  return { bound, limitName };
}

/** damaged_ship_roll._band_roll: smallest and largest |M / Z| for restoring c C, c in BAND, resonance included [rad]. */
function bandRoll(stiffness, rest, dampingOmega, moment) {
  const factors = [...BAND];
  const tuned = -rest / stiffness;
  if (BAND[0] < tuned && tuned < BAND[1]) factors.push(tuned);
  const rolls = factors.map(c => Math.abs(moment) / Math.hypot(c * stiffness + rest, dampingOmega));
  return [Math.min(rolls[0], rolls[1]), Math.max(...rolls)];
}

/** damaged_ship_roll._harmonic_share: bound on mean heel plus higher harmonics as a fraction of peak roll. */
function harmonicShare(stiffness, effectiveStiffness, damping, inertia, omega) {
  const stat = effectiveStiffness / stiffness;
  const mass = inertia * omega ** 2 / stiffness;
  const drag = damping * omega / stiffness;
  const cutoff = 400;
  let total = 0;
  for (let n = 2; n < cutoff; n += 1) total += 1 / ((stat - mass * n ** 2) ** 2 + (drag * n) ** 2);
  let tail = 1 / (drag ** 2 * (cutoff - 1));
  const gap = mass - stat / cutoff ** 2;
  if (gap > 0) tail = Math.min(tail, 1 / (3 * gap ** 2 * (cutoff - 1) ** 3));
  return 0.1 * Math.sqrt(1 / stat ** 2 + 2 * (total + tail));
}

function compute(a) {
  const mass = 1000 * a.displacement_t;
  const height = a.wave_height_m;
  const heading = a.heading_deg;
  const wave = 2 * Math.PI / a.wave_period_s;
  const slope = wave ** 2 * height / (2 * G);
  if (!withinLimit(slope, 0.1)) throw new RefusedInput('wave_height_m: wave slope kH/2 exceeds 0.1; lower wave_height_m or lengthen wave_period_s');
  const omega = wave - (wave ** 2 / G) * a.speed_m_s * Math.cos(heading * Math.PI / 180);
  if (!(omega > 0)) throw new RefusedInput('speed_m_s: encounter frequency must be positive; lower speed_m_s for this heading');
  let inertia;
  let radius;
  if (a.effective_inertia_kg_m2 !== undefined) {
    inertia = a.effective_inertia_kg_m2;
    radius = Math.sqrt(inertia / mass);
  } else {
    radius = a.effective_radius_m;
    inertia = mass * radius ** 2;
  }
  const gm = a.damaged_gm_m;
  const linearLimit = a.linear_limit_deg;
  const end = a.limit_angle_deg === undefined ? null : a.limit_angle_deg;
  const period = 2 * Math.PI * radius / Math.sqrt(G * gm);
  const stiffness = mass * G * gm;
  const critical = 2.0 * Math.sqrt(stiffness * inertia);
  const ratio = a.damping_ratio;
  const flood = floodResponse(a.floodwater, omega);
  const [exRe, exIm] = flood.excess;

  const encounterPeriod = 2 * Math.PI / omega;
  const waveNm = heading === 0 || heading === 180 ? 0.0 : stiffness * slope * Math.sin(heading * Math.PI / 180);
  const tankStiffness = -exRe;
  const tankDamping = -exIm / omega;
  const baselineDamping = ratio * critical;
  if (stiffness + tankStiffness <= 0) throw new RefusedInput('damaged_gm_m: nonpositive total restoring stiffness; check damaged_gm_m and the floodwater');
  const totalDamping = baselineDamping + tankDamping;
  let response = [0, 0];
  if (waveNm) {
    response = cdiv([waveNm, 0], [stiffness + tankStiffness - inertia * omega ** 2, omega * totalDamping]);
    if (!(cabs(response) <= Math.PI / 2)) throw new RefusedInput('linear_limit_deg: computed roll amplitude above 90 deg; check the inputs');
  }
  const linear = cabs(response) * DEG;
  const wallLimit = 0.4 * a.floodwater.depth_m / a.floodwater.breadth_m / cabs(flood.gain);
  const { bound, limitName } = governingLimit(end, wallLimit);
  // Energy bound on peak-to-peak travel, valid with a nonzero mean heel.
  const spanDeg = SPAN_PER_RESONANT * Math.abs(waveNm) / (omega * totalDamping) * DEG;
  // GM only: GZ may lie anywhere in the verified +-10 % band, so take the roll over restoring 0.9 C to 1.1 C.
  const [low, high] = bandRoll(stiffness, tankStiffness - inertia * omega ** 2, omega * totalDamping, waveNm);
  const band = [low * DEG, high * DEG];
  const gz = 'supply the damaged GZ curve to the digitalmodel engine';
  if (!withinLimit(band[1], linearLimit)) {
    throw new RefusedInput(`linear_limit_deg: linear roll over restoring 0.9 to 1.1 x GM reaches ${band[1].toFixed(3)} deg, `
      + `above linear_limit_deg ${linearLimit.toFixed(3)} deg; ${gz}`);
  }
  if (!strictlyBelow(spanDeg, linearLimit)) {
    throw new RefusedInput(`linear_limit_deg: near resonance: the energy bound ${spanDeg.toFixed(3)} deg on the roll span `
      + `reaches linear_limit_deg ${linearLimit.toFixed(3)} deg, so a larger roll cannot be excluded; ${gz}`);
  }
  let share = 0.0;
  if (waveNm) {
    if (!strictlyBelow(-tankStiffness, BAND[0] * stiffness)) {
      throw new RefusedInput(`floodwater: lower restoring band cannot exclude nonzero mean heel; ${gz}`);
    }
    share = harmonicShare(stiffness, stiffness + tankStiffness, totalDamping, inertia, omega);
  }
  if (!strictlyBelow(share, HARMONIC_LIMIT)) {
    throw new RefusedInput(`wave_period_s: near a superharmonic resonance: mean and higher harmonics may reach `
      + `${share.toFixed(3)} of the peak (limit ${HARMONIC_LIMIT}); ${gz}`);
  }
  if (waveNm && tankStiffness < 0 && linearLimit * Math.PI / 180 < bound) {
    throw new RefusedInput(`linear_limit_deg: nonzero mean heel cannot be excluded beyond linear_limit_deg `
      + `${linearLimit.toFixed(3)} deg up to ${limitName}; ${gz}`);
  }
  const harmonic = 1 / (1 - share);
  const peak = band[1] * harmonic / DEG;
  if (!withinLimit(peak * DEG, linearLimit)) {
    throw new RefusedInput(`linear_limit_deg: roll with harmonic allowance ${(peak * DEG).toFixed(3)} deg is above `
      + `linear_limit_deg ${linearLimit.toFixed(3)} deg; ${gz}`);
  }
  if (!strictlyBelow(peak, bound)) throw new RefusedInput(`limit_angle_deg: roll reaches ${limitName}, which governs; the screen does not apply`);
  const warnings = [end === null
    ? 'Range of stability not established without GZ or limit_angle_deg.'
    : 'Vanishing angle not established. Margin uses available range only.'];
  const floodNm = cabs([exRe * response[0] - exIm * response[1], exRe * response[1] + exIm * response[0]]);
  const total = waveNm + floodNm;
  return {
    result: {
      natural_period_s: period,
      encounter_period_s: encounterPeriod,
      sloshing_period_s: flood.period,
      damaged_gm_m: gm,
      damping_ratio: ratio,
      linear_limit_deg: linearLimit,
      linear_amplitude_deg: linear,
      linear_valid: true,
      linear_band_deg: band,
      harmonic_factor: harmonic,
      integrated_amplitude_deg: null,
      roll_amplitude_deg: peak * DEG,
      vanishing_angle_deg: null,
      range_end_deg: end,
      margin_deg: end === null ? null : end - peak * DEG,
      wave_moment_nm: waveNm,
      floodwater_moment_nm: floodNm,
      wave_share: total ? waveNm / total : null,
      floodwater_share: total ? floodNm / total : null,
    },
    method: 'One-degree-of-freedom linear roll at the encounter frequency: Theta = M / (C + K - I we^2 + i we (B + '
      + 'B_tank)), the complex-impedance response of the engine (digitalmodel #9504), with the wave moment of JMSE 14 (2026) 1829 '
      + 'eq. 19 (assumed unit effective slope, assumed sin(mu) oblique projection) and the floodwater as one '
      + 'slack rectangular surface (EN400 4.8.3.1) with an assumed single-mode sloshing gain; only its excess over the '
      + 'static free surface is added. GM only: the largest roll over restoring 0.9 to 1.1 x GM, resonance included, '
      + 'times a harmonic allowance for mean heel and higher harmonics, checked against the verified linear limit and '
      + 'an energy bound on the roll span (digitalmodel #9504).',
    references: [
      'USNA EN400 Principles of Ship Performance (Summer 2020), §4.8.3.1, printed pages 4-29 to 4-30: free-surface '
        + 'moment of a rectangular surface',
      'J. Mar. Sci. Eng. 14 (2026) 1829, eq. 19: beam-wave roll moment (excitation only; effective wave slope taken '
        + 'as 1, assumed)',
      'Water 9 (2017) 646, eq. 1: first sloshing mode of a rectangular tank',
      'digitalmodel naval_architecture.damaged_ship_roll.damaged_ship_roll (digitalmodel #9478, #9484, #9504)',
    ],
    assumptions: [
      'Displacement in t, floodwater density in kg/m3, g = 9.81 m/s2.',
      'Every input is the caller\'s; nothing is defaulted.',
      'Effective wave slope r of JMSE 14 (2026) 1829 eq. 19 taken as 1 (assumed; no diffraction or hull-form '
        + 'reduction).',
      'Oblique wave moment projected by sin(heading) (assumed); zero in head and following seas.',
    ],
    validity_range: [...LIMITS],
    warnings,
  };
}

// A made-up damaged barge in a 16 s beam swell (parity case 1); the closed-form resonance is in the golden cases.
const EXAMPLE = {
  displacement_t: 12000,
  damping_ratio: 0.1,
  effective_radius_m: 9.5,
  wave_height_m: 1,
  wave_period_s: 16,
  heading_deg: 90,
  speed_m_s: 0,
  floodwater: {
    length_m: 20, breadth_m: 10, depth_m: 2, permeability: 0.95, density_kg_m3: 1025, slosh_damping_ratio: 0.1,
  },
  damaged_gm_m: 3.2,
  linear_limit_deg: 8,
  limit_angle_deg: 12,
};

module.exports = {
  name: 'damaged_ship_roll_screen',
  title: 'Damaged ship roll',
  description: 'Linear roll bound of a damaged ship with floodwater in a regular wave, GM only.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.naval_architecture.damaged_ship_roll.damaged_ship_roll'],
  source: 'mcp-server/tools/damaged-ship-roll-screen.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Closed-form resonance of digitalmodel#9478 (H = 1.2 - 0.4i, Z/C = 0.2i, roll 0.05 rad; band '
        + '0.9-1.1 x GM minimum 0.01 / sqrt(0.05) rad; span bound 6.364 deg refused at a 5 deg limit). DTMB 5415 damaged '
        + 'model of Begovic et al. (STAB 2015, Table 3), as in the engine test with gz_curve=None: displacement 0.083 t, '
        + 'GM 0.0272478527 m, radius 0.136 m, gives a natural period 1.652792 s against the measured 1.518 s, 8.880 % '
        + 'above. No published damaged-roll amplitude is pinned.',
    },
    known_limits: [
      'GM-only branch; no GZ curve, lost-buoyancy result or damping components, so no time integration.',
      'The GM-only bound refuses most cases near roll resonance; the engine with a GZ table integrates them.',
      'Floodwater inertia share is not established; the measured damaged period lies between the two inertia bounds.',
    ],
  },
  catalog: {
    label: { text: 'damaged ship roll', intro: 'screen the roll of a damaged ship with floodwater in waves' },
    page: {
      summary: 'Roll amplitude of a damaged ship or barge in a regular wave, with the moving floodwater as one slack '
        + 'surface: natural, encounter and sloshing periods, the wave and floodwater moments and their shares, and '
        + 'the margin to a limit angle. GM only: a bound over 0.9 to 1.1 x GM within a verified 10 % GZ linear limit.',
      basis: 'USNA EN400 (Summer 2020) §4.8.3.1 and JMSE 14 (2026) 1829, as implemented by digitalmodel',
      example: 'A damaged barge of 12000 t with damaged GM 3.2 m and roll radius 9.5 m meets a 1 m beam wave of 16 s, '
        + 'with floodwater 20 m by 10 m by 2 m deep. What is the roll amplitude and the margin to 12 deg?',
    },
  },
};
