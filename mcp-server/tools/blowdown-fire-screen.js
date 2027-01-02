'use strict';

// Wall heat-up in a fire and time to rupture of a vessel or pipe wall while it blows down (screening).
// Port of digitalmodel.technical_safety.blowdown_screen.screen_time_to_rupture (digitalmodel #3821):
//   lumped wall   rho c t dT/dt = alpha q - eps sigma (T^4 - Ts^4) - h (T - Ts)   (RK4, bounded step)
//   hoop stress   sigma_h = p (D_o - t) / (2 t)                                    (thin wall, mean diameter)
//   rupture       first time sigma_h reaches the strength at the wall temperature
// The incident flux, the wall properties, the depressuring curve and the strength curve are the user's; the engine's
// citation sidecars are filled with 'user input' by the parity adapter. The edition-keyed flux selection of fire_heat_load.screen_fire_heat_load and
// the need-and-delay screen screen_blowdown_need are not ported: the user gives the flux and the start delay.
const { RefusedInput } = require('./common');
const { atMost, atLeast, below } = require('../limits');
const { declaredUnit } = require('../unit-check');

const STEFAN_BOLTZMANN = 5.670374419e-8; // W/(m2 K4), CODATA 2018, exact in the 2019 SI
const LUMPED_BIOT_LIMIT = 0.1;
const KELVIN_OFFSET = 273.15;
const MAX_POINTS = 50;
const MAX_STEPS = 200000;
const MAX_DURATION = 86400;
const THIN_WALL_MIN_RATIO = 20; // od / t; t at most a tenth of the outer radius

const REFERENCES = [
  'Incropera, DeWitt, Bergman and Lavine, Fundamentals of Heat and Mass Transfer, 6th ed. (2007), '
    + 'Chapter 5, Transient Conduction (sections 5.2 and 5.3 assumed)',
  'Young and Budynas, Roark\'s Formulas for Stress and Strain, 7th ed. (2002), '
    + 'Chapter 13, pressure vessels and pipes (Table 13.1 assumed)',
  'digitalmodel technical_safety.blowdown_screen.screen_time_to_rupture',
];

// Identical schemas are shared on the wire (server.js discoverySchema), so the unit is all a field states.
const num = unit => ({ type: 'number', exclusiveMinimum: 0, description: `[${unit}]` });
const curve = unit => ({
  type: 'array',
  items: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'number' } },
  description: `[${unit}]`,
});
const celsius = { type: 'number', exclusiveMinimum: -273.15, description: '[degC]' };
const fraction = { type: 'number', minimum: 0, maximum: 1, description: '[-]' };
const seconds = { type: 'number', minimum: 0, description: '[s]' };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'q_kw_m2', 'wt_m', 'od_m', 'rho_kg_m3', 'cp_j_kg_k',
    'k_w_m_k', 'alpha', 'eps', 'h_w_m2_k', 'wall_c', 'sink_c',
    'p0_mpa', 'p_curve', 's_curve', 'delay_s', 'fire_s',
  ],
  properties: {
    q_kw_m2: num('kW/m2'),
    wt_m: num('m'),
    od_m: num('m'),
    rho_kg_m3: num('kg/m3'),
    cp_j_kg_k: num('J/(kg K)'),
    k_w_m_k: num('W/(m K)'),
    alpha: fraction,
    eps: fraction,
    h_w_m2_k: { type: 'number', minimum: 0, description: '[W/(m2 K)]' },
    wall_c: celsius,
    sink_c: celsius,
    p0_mpa: num('MPa'),
    p_curve: curve('s, MPa'),
    s_curve: curve('degC, MPa'),
    delay_s: seconds,
    fire_s: seconds,
  },
};

const unitChecks = [
  {
    field: 'q_kw_m2', unit: 'kW/m2', low: 10, high: 500,
    basis: 'incident fluxes for hydrocarbon pool and jet fires are of the order of 100 to 350 kW/m2',
    hint: 'A flux in W/m2 must be divided by 1000.',
  },
  {
    field: 'wt_m', unit: 'm', low: 0.0005, high: 0.3,
    basis: 'vessel and pipe walls are from about 1 mm to 300 mm thick',
    hint: 'A thickness in mm must be divided by 1000.',
  },
];

/** Schema-validated pairs of finite numbers for p_curve or s_curve, in the declared column units. */
function curveRows(rows, name) {
  const { description, items } = inputSchema.properties[name];
  const [xUnit, yUnit] = declaredUnit(description, items);
  for (let i = 1; i < rows.length; i += 1) {
    if (rows[i][0] <= rows[i - 1][0]) {
      const quantity = name === 'p_curve' ? 'time' : 'temperature';
      return `${name}.${i}.0: ${quantity} in ${xUnit} must be greater than in the previous row`;
    }
  }
  const negative = rows.findIndex(([, y]) => y < 0);
  if (negative !== -1) {
    const quantity = name === 'p_curve' ? 'gauge pressure' : 'strength';
    return `${name}.${negative}.1: ${quantity} must be at least 0 ${yUnit}`;
  }
  return null;
}

// Python's math.isclose with rel_tol 1e-9 and abs_tol 0.
const isClose = (a, b) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));

/** The server validates all required scalars and curve cells against inputSchema before this check. */
function crossCheck(args) {
  if (args.alpha === 0) return 'alpha must be positive for a fire exposure';
  if (args.fire_s === 0) return 'fire_s must be positive';
  if (args.fire_s > MAX_DURATION) return `fire_s must be at most ${MAX_DURATION} s`;
  for (const [name, min] of [['p_curve', 1], ['s_curve', 2]]) {
    if (args[name].length < min || args[name].length > MAX_POINTS) return `${name} needs ${min} to ${MAX_POINTS} points`;
  }
  for (const name of ['p_curve', 's_curve']) {
    const problem = curveRows(args[name], name);
    if (problem) return problem;
  }
  const [t0, p0] = args.p_curve[0];
  if (t0 !== 0 || !isClose(p0, args.p0_mpa)) {
    return 'p_curve must start at time 0 s with the initial gauge pressure in MPa';
  }
  // Thin-wall limit: the mean-diameter hoop stress understates Lame's bore stress by the factor
  // 2 (ro^2 + ri^2) / (2 ro - 1)^2 in units of t, which is 1.00277 at od/t = 20 and 1.111 at od/t = 4.
  if (!atLeast(args.od_m / args.wt_m, THIN_WALL_MIN_RATIO)) {
    return `od_m / wt_m must be at least ${THIN_WALL_MIN_RATIO}: a thicker wall is outside the thin-wall hoop stress `
      + 'of this screen, which would understate the bore stress';
  }
  return null;
}

/** numpy.interp for an increasing abscissa: clamped at both ends. */
function interp(x, xs, ys) {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid;
    else hi = mid;
  }
  const slope = (ys[lo + 1] - ys[lo]) / (xs[lo + 1] - xs[lo]);
  return slope * (x - xs[lo]) + ys[lo];
}

/** scipy.optimize.brentq with its defaults (xtol 2e-12, rtol 4 eps, 100 iterations). */
function brentq(f, xa, xb) {
  const xtol = 2e-12;
  const rtol = 4 * Number.EPSILON;
  let xpre = xa;
  let xcur = xb;
  let xblk = 0;
  let fblk = 0;
  let spre = 0;
  let scur = 0;
  let fpre = f(xpre);
  let fcur = f(xcur);
  if (fpre * fcur > 0) throw new Error('f(a) and f(b) must have different signs');
  if (fpre === 0) return xpre;
  if (fcur === 0) return xcur;
  const negative = v => v < 0 || Object.is(v, -0);
  for (let i = 0; i < 100; i += 1) {
    if (fpre !== 0 && fcur !== 0 && negative(fpre) !== negative(fcur)) {
      xblk = xpre;
      fblk = fpre;
      spre = xcur - xpre;
      scur = spre;
    }
    if (Math.abs(fblk) < Math.abs(fcur)) {
      xpre = xcur; xcur = xblk; xblk = xpre;
      fpre = fcur; fcur = fblk; fblk = fpre;
    }
    const delta = (xtol + rtol * Math.abs(xcur)) / 2;
    const sbis = (xblk - xcur) / 2;
    if (fcur === 0 || Math.abs(sbis) < delta) return xcur;
    if (Math.abs(spre) > delta && Math.abs(fcur) < Math.abs(fpre)) {
      let stry;
      if (xpre === xblk) {
        stry = -fcur * (xcur - xpre) / (fcur - fpre);
      } else {
        const dpre = (fpre - fcur) / (xpre - xcur);
        const dblk = (fblk - fcur) / (xblk - xcur);
        stry = -fcur * (fblk * dblk - fpre * dpre) / (dblk * dpre * (fblk - fpre));
      }
      if (2 * Math.abs(stry) < Math.min(Math.abs(spre), 3 * Math.abs(sbis) - delta)) {
        spre = scur;
        scur = stry;
      } else {
        spre = sbis;
        scur = sbis;
      }
    } else {
      spre = sbis;
      scur = sbis;
    }
    xpre = xcur;
    fpre = fcur;
    if (Math.abs(scur) > delta) xcur += scur;
    else xcur += (sbis > 0 ? delta : -delta);
    fcur = f(xcur);
  }
  throw new Error('brentq did not converge');
}

/** math.nextafter(t, inf) for t >= 0. */
function nextUp(t) {
  if (t === 0) return Number.MIN_VALUE;
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, t);
  view.setBigUint64(0, view.getBigUint64(0) + 1n);
  return view.getFloat64(0);
}

/** screen_time_to_rupture: the engine's loop, step for step. */
function timeToRupture(args) {
  const step0 = 1; // the engine's default time_step_s
  const start = args.delay_s;
  const duration = args.fire_s;
  const pxs = args.p_curve.map(r => r[0]);
  const pys = args.p_curve.map(r => r[1]);
  const sxs = args.s_curve.map(r => r[0]);
  const sys = args.s_curve.map(r => r[1]);
  const qAbs = args.alpha * args.q_kw_m2 * 1e3;
  if (!Number.isFinite(qAbs)) throw new RefusedInput('q_kw_m2: the absorbed flux alpha x q is outside the numeric range');
  const capacity = args.rho_kg_m3 * args.cp_j_kg_k * args.wt_m;
  const tSink = args.sink_c + KELVIN_OFFSET;
  const eps = args.eps;
  const h = args.h_w_m2_k;
  const tw = args.wt_m;
  const dOut = args.od_m;

  const rate = tempK => (qAbs - (eps * STEFAN_BOLTZMANN * (tempK ** 4 - tSink ** 4) + h * (tempK - tSink))) / capacity;
  const hoop = p => p * (dOut - tw) / (2 * tw);
  const pressure = t => (t < start ? args.p0_mpa : interp(t - start, pxs, pys));
  const strengthAt = c => (c < sxs[0] || c > sxs[sxs.length - 1] ? null : interp(c, sxs, sys));
  const change = (tempK, dt) => {
    const k1 = rate(tempK);
    const k2 = rate(tempK + 0.5 * dt * k1);
    const k3 = rate(tempK + 0.5 * dt * k2);
    const k4 = rate(tempK + dt * k3);
    return dt * (k1 + 2 * k2 + 2 * k3 + k4) / 6;
  };

  let peakC = -Infinity;
  let samples = 0;
  let last = null;
  let t = 0;
  let tempC = args.wall_c;
  let tempK = tempC + KELVIN_OFFSET;
  let status = 'no_rupture';
  let ruptureTime = null;
  let stop = duration;
  const breaks = pxs.map(x => start + x);
  let breakIndex = 0;
  let boundary = breaks[breakIndex++];
  let step = 1;
  for (;;) {
    tempK = tempC + KELVIN_OFFSET;
    const p = pressure(t);
    const strength = strengthAt(tempC);
    if (strength === null) {
      status = 'strength_curve_exceeded';
      stop = t;
      break;
    }
    const stress = hoop(p);
    if (tempC > peakC) peakC = tempC;
    samples += 1;
    last = { wall_temperature_c: tempC, pressure_mpa: p, hoop_stress_mpa: stress, strength_mpa: strength };
    if (ruptureTime !== null || atMost(strength, stress)) {
      status = 'rupture';
      stop = t;
      ruptureTime = t;
      break;
    }
    if (t >= duration) break;
    if (samples > MAX_STEPS) {
      throw new RefusedInput(`more than ${MAX_STEPS} steps are needed: shorten fire_s`);
    }
    while (boundary <= t) boundary = breakIndex < breaks.length ? breaks[breakIndex++] : Infinity;
    if (t >= step * step0) step += 1;
    let end = Math.min(step * step0, boundary, duration);
    // Resolve the shortest thermal time constant along this step.
    let dt = end - t;
    for (;;) {
      const upper = tempK + dt * Math.max(0, rate(tempK));
      const lossSlope = h + 4 * eps * STEFAN_BOLTZMANN * upper ** 3;
      if (dt * lossSlope <= 0.01 * capacity) break;
      dt *= 0.5;
      if (!Number.isFinite(lossSlope) || dt === 0) {
        throw new RefusedInput('q_kw_m2: the wall heating rate is outside the numeric range of this screen');
      }
    }
    end = Math.min(end, t + dt);
    if (end <= t) throw new RefusedInput('fire_s: the integration cannot advance');
    const t0 = t;
    const c0 = tempC;
    const k0 = tempK;
    const temperature = at => c0 + change(k0, at - t0);
    let nextC = temperature(end);
    if (!Number.isFinite(nextC) || nextC <= -KELVIN_OFFSET) throw new RefusedInput('wall temperature integration diverged');
    // The first strength knot crossed on this step, on the same RK4 trajectory.
    const lo = Math.min(c0, nextC);
    const hi = Math.max(c0, nextC);
    const knots = sxs.filter(x => lo < x && x < hi);
    if (knots.length) {
      const knot = nextC > c0 ? Math.min(...knots) : Math.max(...knots);
      end = brentq(at => temperature(at) - knot, t0, end);
      end = Math.max(end, nextUp(t0));
      nextC = knot;
    }
    const nextStrength = strengthAt(nextC);
    if (nextStrength === null) {
      // No knot lies strictly inside this step, so the wall starts it on the end knot of s_curve and leaves the
      // curve at once: the run stops at t0, with the state already sampled there.
      status = 'strength_curve_exceeded';
      stop = t0;
      break;
    }
    const slope = nextC !== c0 ? (nextStrength - strength) / (nextC - c0) : 0;
    const stressRate = (hoop(pressure(end)) - stress) / (end - t0);
    const endAt = end;
    const endC = nextC;
    const excessRate = at => stressRate - slope * rate(temperature(at) + KELVIN_OFFSET);
    const excess = at => {
      const temp = at === endAt ? endC : temperature(at);
      return stress - strength + stressRate * (at - t0) - slope * (temp - c0);
    };
    let peak = end;
    if (excessRate(t0) > 0 && excessRate(end) < 0) peak = brentq(excessRate, t0, end);
    if (excess(peak) >= 0) {
      ruptureTime = brentq(excess, t0, peak);
      if (ruptureTime < end) {
        end = ruptureTime;
        nextC = temperature(ruptureTime);
      }
    }
    t = end;
    tempC = nextC;
  }
  const peakK = samples ? peakC + KELVIN_OFFSET : tempK;
  const hRad = eps * STEFAN_BOLTZMANN * (peakK + tSink) * (peakK ** 2 + tSink ** 2);
  const biot = (h + hRad) * tw / args.k_w_m_k;
  return {
    status,
    time_to_rupture_s: ruptureTime,
    stop_time_s: stop,
    peak_wall_temperature_c: samples ? peakC : null,
    biot_number: biot,
    lumped_model_valid: below(biot, LUMPED_BIOT_LIMIT),
    samples,
    at_stop: last,
  };
}

function compute(args) {
  const r = timeToRupture(args);
  const warnings = [];
  if (!r.lumped_model_valid) {
    warnings.push(`Biot number ${r.biot_number.toPrecision(3)} is 0.1 or more: the wall is not at one temperature `
      + 'through its thickness and the lumped result does not hold.');
  }
  if (r.status === 'strength_curve_exceeded') {
    warnings.push('The wall temperature left the range of s_curve: the strength, and so the rupture time, '
      + 'is not established beyond it.');
  }
  warnings.push('Heat taken by the contents is not modelled: the result applies to a wall section not wetted by liquid.');
  return {
    result: {
      status: r.status,
      time_to_rupture_s: r.time_to_rupture_s,
      stop_time_s: r.stop_time_s,
      peak_wall_temperature_c: r.peak_wall_temperature_c,
      biot_number: r.biot_number,
      lumped_model_valid: r.lumped_model_valid,
      samples: r.samples,
      at_stop: r.at_stop,
    },
    method: 'Lumped wall energy balance per unit area, rho c t dT/dt = alpha q - eps sigma (T^4 - Ts^4) - h (T - Ts), '
      + 'integrated by RK4 with the step bounded by the thermal time constant and ending at pressure and strength '
      + 'knots. Thin-wall hoop stress p (D_o - t) / (2 t). Pressure holds until blowdown starts, then follows the '
      + 'depressuring curve (held after its last point). Rupture is the first time the hoop stress reaches the '
      + 'strength at the wall temperature (within 1e-9 relative).',
    references: REFERENCES,
    assumptions: [
      'The incident flux, wall properties, depressuring curve and strength curve are the user\'s, with their sources; '
        + 'the tool bundles none of them.',
      'Time zero is detection, taken at fire start. Constant wall properties; no heat to the contents.',
    ],
    validity_range: [
      'The lumped model requires a Biot number below 0.1 (screening assumption).',
      `Thin wall: od_m / wt_m of at least ${THIN_WALL_MIN_RATIO}, where the mean-diameter hoop stress is within 0.28 % `
        + 'below the Lame bore stress; thicker walls are refused.',
      'Longitudinal stress, end loads, local heating, creep and the blowdown hydraulics are not calculated.',
      `Curves of at most ${MAX_POINTS} points; at most ${MAX_STEPS} integration steps.`,
    ],
    warnings,
  };
}

// The digitalmodel blowdown_screen test case: 10 mm steel wall, 100 kW/m2, no losses, manual start
// at 180 s. Strength 400 MPa at 20 degC falling to 0 at 820 degC; at 10 MPa the hoop stress is 250 MPa, reached at
// 320 degC, after 300 K x 39,250 / 100,000 = 117.75 s.
const EXAMPLE = {
  q_kw_m2: 100,
  wt_m: 0.01,
  od_m: 0.51,
  rho_kg_m3: 7850,
  cp_j_kg_k: 500,
  k_w_m_k: 45,
  alpha: 1,
  eps: 0,
  h_w_m2_k: 0,
  wall_c: 20,
  sink_c: 20,
  p0_mpa: 10,
  p_curve: [[0, 10], [60, 2]],
  s_curve: [[20, 400], [820, 0]],
  delay_s: 180,
  fire_s: 600,
};

module.exports = {
  name: 'blowdown_fire_screen',
  title: 'Fire heat-up and time to rupture of a vessel wall during blowdown',
  description: 'Vessel wall heat-up in a fire and time to rupture during blowdown: lumped wall, hoop stress.',
  listDescription: 'Vessel wall fire heat-up and rupture time in blowdown.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.technical_safety.blowdown_screen.screen_time_to_rupture'],
  source: 'mcp-server/tools/blowdown-fire-screen.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Closed forms of the digitalmodel tests: with no losses the wall heats at alpha q / (rho c t) = '
        + '100,000 / 39,250 = 2.5478 K/s, so a 10 mm steel wall at 10 MPa (hoop stress 250 MPa) reaches the 320 degC '
        + 'strength of 250 MPa after 117.75 s; blowing down from 0 s to 2 MPa (50 MPa) moves rupture to 720 degC, '
        + '274.75 s. No published fire test or worked example is pinned.',
    },
    known_limits: [
      'The incident flux is the user\'s: the edition-keyed flux choice and water-deluge credit of digitalmodel '
        + 'fire_heat_load are not ported.',
      'The need for blowdown and its start delay are the user\'s: digitalmodel screen_blowdown_need is not ported.',
      'One lumped wall section, dry inside; no heat to the contents, no creep, no longitudinal or local stress.',
    ],
  },
  catalog: {
    label: { text: 'blowdown fire screen', intro: 'estimate when a vessel wall in a fire ruptures during blowdown' },
    page: {
      summary: 'Heats one wall section of a vessel or pipe in a fire of the incident flux the user gives (lumped '
        + 'capacitance with re-radiation and convection) while the pressure follows the user\'s depressuring curve, and '
        + 'finds the first time the thin-wall hoop stress reaches the user\'s strength at temperature.',
      basis: 'lumped capacitance (Incropera et al. 2007) and thin-wall hoop stress (Roark 7th ed.), as implemented by digitalmodel',
      example: 'A 10 mm steel vessel wall at 10 MPa sees 100 kW/m2 and blowdown starts 180 s after detection. When '
        + 'does the wall rupture?',
    },
  },
};
