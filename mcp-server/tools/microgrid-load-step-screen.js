'use strict';

// Microgrid load step: initial RoCoF, frequency nadir, steady state, settling time and load shed of an island.
// Port of digitalmodel.power.generation_screens.microgrid_load_step_screen (#8071, part of digitalmodel#8065),
// with the same order of arithmetic. Frequency and RoCoF limits are user inputs; no IEEE 1547 or NERC values are held.

const { atMost, atLeast } = require('../limits');

const REFERENCES = [
  'Kundur, Power System Stability and Control (1994), section 3.9: swing equation, inertia constant H',
  'Kundur (1994), section 11.1: governor droop and composite regulating characteristic',
  'Frequency and RoCoF limits: user supplied (IEEE 1547 and NERC values not held here)',
];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['inertia_constant_h_s', 'droop_pct', 'system_mva', 'step_load_mw', 'spinning_reserve_mw'],
  properties: {
    inertia_constant_h_s: { type: 'number', exclusiveMinimum: 0, maximum: 30, title: 'H [s]', description: 'Inertia H [s]' },
    droop_pct: { type: 'number', exclusiveMinimum: 0, maximum: 20, title: 'Governor [%]', description: 'Governor droop [%]' },
    system_mva: { type: 'number', exclusiveMinimum: 0, maximum: 100000, description: 'Base [MVA]' },
    step_load_mw: { type: 'number', exclusiveMinimum: 0, maximum: 100000, title: '[MW]', description: 'Load step [MW]' },
    spinning_reserve_mw: { type: 'number', minimum: 0, maximum: 100000, title: '[MW]', description: 'Reserve [MW]' },
    governor_time_constant_s: { type: 'number', exclusiveMinimum: 0, maximum: 100, title: 'Tg [s]', description: 'Governor Tg [s]' },
    load_damping_pu: { type: 'number', minimum: 0, maximum: 10, description: 'D, default 0 [pu/pu]' },
    nominal_frequency_hz: { enum: [50, 60], description: 'f0, default 60 [Hz]' },
    nadir_limit_hz: { type: 'number', exclusiveMinimum: 0, maximum: 60, description: 'Min [Hz]' },
    rocof_limit_hz_per_s: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: 'Max |RoCoF| [Hz/s]' },
  },
};

function crossCheck(a) {
  const f0 = a.nominal_frequency_hz ?? 60;
  if (a.nadir_limit_hz !== undefined && a.nadir_limit_hz >= f0) {
    return `nadir_limit_hz: must be below nominal_frequency_hz (${f0} Hz)`;
  }
  return null;
}

// Python float modulo (result takes the sign of the divisor).
const pyMod = (x, m) => x - m * Math.floor(x / m);

// digitalmodel _settling_from_envelope: doubling bracket, then bisection.
function settlingFromEnvelope(envelope, xssAbs, timeScale, band = 0.02, start = 0.0) {
  const target = band * xssAbs;
  if (target <= 0) return Infinity;
  let lo = Math.max(0.0, start);
  let hi = Math.max(lo + timeScale, lo + 1e-9);
  let bracketed = false;
  for (let i = 0; i < 200; i += 1) {
    if (envelope(hi) <= target) { bracketed = true; break; }
    hi *= 2.0;
  }
  if (!bracketed) return Infinity;
  if (envelope(lo) <= target) return lo;
  for (let i = 0; i < 200; i += 1) {
    const mid = 0.5 * (lo + hi);
    if (envelope(mid) > target) lo = mid; else hi = mid;
  }
  return hi;
}

// digitalmodel _step_response: exact step response of 2H Tg s^2 + (2H + D Tg) s + (D + 1/R).
function stepResponse(h, r, d, tg, p) {
  const a2 = 2.0 * h * tg;
  const a1 = 2.0 * h + d * tg;
  const a0 = d + 1.0 / r;
  const xss = -p / a0;
  const dx0 = -p / (2.0 * h);
  const wn = Math.sqrt(a0 / a2);
  const zeta = a1 / (2.0 * Math.sqrt(a0 * a2));
  const sigma = zeta * wn;
  let tN; let xN; let settling;
  if (zeta < 1.0 - 1e-9) {
    const wd = wn * Math.sqrt(1.0 - zeta ** 2);
    const a = -xss;
    const b = (dx0 + sigma * a) / wd;
    tN = pyMod(Math.atan2(wd * b - sigma * a, sigma * b + wd * a), Math.PI) / wd;
    xN = xss + Math.exp(-sigma * tN) * (a * Math.cos(wd * tN) + b * Math.sin(wd * tN));
    settling = settlingFromEnvelope(t => Math.hypot(a, b) * Math.exp(-sigma * t), Math.abs(xss), 1.0 / sigma);
  } else if (zeta > 1.0 + 1e-9) {
    const root = Math.sqrt(a1 ** 2 - 4.0 * a2 * a0);
    const r1 = (-a1 + root) / (2.0 * a2);
    const r2 = (-a1 - root) / (2.0 * a2);
    const c2 = (dx0 + r1 * xss) / (r2 - r1);
    const c1 = -xss - c2;
    const ratio = c1 !== 0 ? -r2 * c2 / (r1 * c1) : 0.0;
    tN = ratio > 0 ? Math.log(ratio) / (r1 - r2) : Infinity;
    if (Number.isFinite(tN) && tN > 0) xN = xss + c1 * Math.exp(r1 * tN) + c2 * Math.exp(r2 * tN);
    else { tN = Infinity; xN = xss; }
    settling = settlingFromEnvelope(t => Math.abs(c1) * Math.exp(r1 * t) + Math.abs(c2) * Math.exp(r2 * t),
      Math.abs(xss), 1.0 / Math.abs(r1));
  } else {
    const rr = -a1 / (2.0 * a2);
    const c1 = -xss;
    const c2 = dx0 - rr * c1;
    tN = c2 !== 0 ? -(rr * c1 + c2) / (rr * c2) : Infinity;
    if (Number.isFinite(tN) && tN > 0) xN = xss + (c1 + c2 * tN) * Math.exp(rr * tN);
    else { tN = Infinity; xN = xss; }
    const tPeak = c2 !== 0 ? -1.0 / rr - c1 / c2 : 0.0;
    settling = settlingFromEnvelope(t => Math.abs(c1 + c2 * t) * Math.exp(rr * t), Math.abs(xss), 1.0 / Math.abs(rr),
      0.02, Math.max(0.0, tPeak));
  }
  return { xNadir: Math.min(xN, xss), tNadir: tN, zeta, wn, settling };
}

function compute(a) {
  const h = a.inertia_constant_h_s;
  const r = a.droop_pct / 100.0;
  const s = a.system_mva;
  const step = a.step_load_mw;
  const reserve = a.spinning_reserve_mw;
  const d = a.load_damping_pu ?? 0.0;
  const f0 = a.nominal_frequency_hz ?? 60.0;
  const tg = a.governor_time_constant_s ?? null;
  const nadirLimit = a.nadir_limit_hz ?? null;
  const rocofLimit = a.rocof_limit_hz_per_s ?? null;

  const p = step / s;
  const warnings = [];
  const rocof = -p / (2.0 * h) * f0;
  const xss = -p / (d + 1.0 / r);

  let nadirDev = null; let tNadir = null; let zeta = null; let wn = null; let settling = null;
  if (tg === null) {
    warnings.push('frequency nadir and settling time not established: give governor_time_constant_s from the unit or governor data');
  } else {
    const resp = stepResponse(h, r, d, tg, p);
    nadirDev = resp.xNadir * f0;
    tNadir = Number.isFinite(resp.tNadir) ? resp.tNadir : null;
    ({ zeta, wn } = resp);
    settling = Number.isFinite(resp.settling) ? resp.settling : null;
  }

  const shedReserve = Math.max(0.0, step - reserve);
  let shedNadir = 0.0;
  let within = null;
  if (shedReserve > 0) {
    warnings.push(`step ${step} MW exceeds spinning reserve ${reserve} MW: shed at least `
      + `${Number(shedReserve.toPrecision(12))} MW; the linear nadir is not valid beyond the reserve`);
  }
  if (nadirLimit !== null) {
    if (nadirDev === null) {
      warnings.push('nadir limit not checked: nadir not established');
    } else if (shedReserve > 0) {
      warnings.push('nadir limit not resolved: the step exceeds the spinning reserve, so the linear nadir is not valid; '
        + 'judge the limit on the post-shed step');
    } else {
      const allowed = nadirLimit - f0;
      within = atLeast(nadirDev, allowed);
      if (!within) shedNadir = step * (1.0 - allowed / nadirDev);
    }
  }
  const unresolved = nadirLimit !== null && within === null;
  let rocofWithin = null;
  let shedRocof = 0.0;
  if (rocofLimit !== null) {
    rocofWithin = atMost(Math.abs(rocof), rocofLimit);
    if (!rocofWithin) shedRocof = step * (1.0 - rocofLimit / Math.abs(rocof));
  }
  if (nadirLimit === null && rocofLimit === null) {
    warnings.push('no frequency or RoCoF limit given: limits are not held here; give the values from the governing '
      + 'interconnection or island rule');
  }
  warnings.push('linear aggregate model: governor output not capped at the reserve; engine or turbine dynamics beyond Tg, '
    + 'inverter resources and protection not modelled');

  const shed = Math.max(shedReserve, shedNadir, shedRocof);
  return {
    result: {
      per_unit_step: p,
      nominal_frequency_hz: f0,
      rocof_hz_per_s: rocof,
      rocof_within_limit: rocofWithin,
      steady_state_deviation_hz: xss * f0,
      steady_state_frequency_hz: f0 + xss * f0,
      frequency_nadir_deviation_hz: nadirDev,
      frequency_nadir_hz: nadirDev === null ? null : f0 + nadirDev,
      time_to_nadir_s: tNadir,
      damping_ratio: zeta,
      natural_frequency_rad_s: wn,
      settling_time_s: settling,
      settling_band_pct: 2.0,
      nadir_within_limit: within,
      load_shed_required_mw: unresolved ? null : shed,
      ...(unresolved && { load_shed_lower_bound_mw: shed }),
    },
    method: 'Aggregate single-machine model in per unit on system_mva, x = df / f0. Swing equation 2H dx/dt = dPm - dPL - D x '
      + '(Kundur 1994, section 3.9) and a droop governor Tg dPm/dt = -dPm - x / R (section 11.1). Initial RoCoF -dPL / (2H) f0; '
      + 'steady state -dPL / (D + 1/R) f0; nadir from the exact step response of 2H Tg s^2 + (2H + D Tg) s + (D + 1/R); '
      + 'settling when the transient envelope stays within 2 % of the steady state. Load shed is the largest of the reserve '
      + 'shortfall and the linear scaling of the step to the nadir or RoCoF limit. '
      + 'When a supplied nadir limit is unresolved, reserve and RoCoF give only a lower bound on load shed.',
    references: [...REFERENCES],
    citations: [{
      code_id: 'Kundur, Power System Stability and Control', publisher: 'McGraw-Hill', revision: '1994',
      section: 'sections 3.9 (swing equation) and 11.1 (governor droop, composite regulating characteristic)',
      note: 'Method locator as ported by digitalmodel power.generation_screens (#8071); no frequency limit values.',
    }],
    assumptions: [
      'Linear aggregate model: one equivalent machine with one governor time constant.',
      'The governor output is not capped at the spinning reserve; beyond the reserve the linear nadir is not valid.',
    ],
    validity_range: [
      'Screening of an islanded system response to a single load step; not a dynamic stability study.',
      'Turbine or engine dynamics beyond Tg, inverter-based resources, voltage-dependent load and protection are not modelled.',
      'Frequency and RoCoF limits come from the caller with their source (IEEE 1547 and NERC values are not held).',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'droop_pct', unit: '%', low: 1, high: 20,
    basis: 'a governor droop below 1 % is most likely a fraction (0.05) entered for a percentage',
    hint: 'A droop given as a fraction must be multiplied by 100.',
  },
];

// Synthetic island: H 5 s on 100 MVA, 5 % droop, a 10 MW step against 20 MW of reserve, Tg 0.5 s, 60 Hz.
const EXAMPLE = {
  inertia_constant_h_s: 5, droop_pct: 5, system_mva: 100, step_load_mw: 10, spinning_reserve_mw: 20,
  governor_time_constant_s: 0.5,
};

module.exports = {
  name: 'microgrid_load_step_screen',
  listTitle: 'Microgrid load step',
  title: 'Microgrid load step (RoCoF, nadir, load shed)',
  description: 'Island frequency after a load step: RoCoF, nadir, settling, shed, from H, droop, Tg (limits are your inputs).',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.power.generation_screens.microgrid_load_step_screen'],
  source: 'mcp-server/tools/microgrid-load-step-screen.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'A fourth-order Runge-Kutta integration of the swing equation and droop governor, written apart from the '
        + 'engine\'s closed form in the website\'s microgrid tool test, agrees with the nadir and its time. '
        + 'The tool example worked again in this batch: p = 10 / 100 = 0.1 pu, RoCoF = -0.1 / (2 x 5) x 60 = -0.6 Hz/s, '
        + 'steady state = -0.1 x 0.05 x 60 = -0.3 Hz, wn = 2 rad/s and zeta = 0.5; an RK4 run (dt 1e-4 s) gives the nadir '
        + '-0.389531 Hz at 1.209 s, the tool values. The golden values are digitalmodel '
        + 'power.generation_screens.microgrid_load_step_screen (review basis of the golden case). No published worked example is pinned.',
    },
    known_limits: [
      'Linear aggregate model: governor output is not capped at the spinning reserve, so where the governor would need more than the reserve the computed nadir is shallower than the real one.',
      'Engine or turbine dynamics beyond the single governor lag Tg, inverter-based resources, load frequency dependence beyond D and protection are not modelled.',
      'Frequency and RoCoF limits come from the user: IEEE 1547 and NERC values are not held, and compliance is not established without them.',
      'Without governor_time_constant_s the nadir and settling time are not established.',
    ],
  },
  example: EXAMPLE,
  verdicts: [{ field: 'nadir_within_limit', pass: true }, { field: 'rocof_within_limit', pass: true }],
  catalog: {
    label: { text: 'microgrid load step frequency response', intro: 'check an island against a sudden load step' },
    page: {
      summary: 'Initial rate of change of frequency, frequency nadir, steady-state deviation, 2 % settling time and the load '
        + 'shed needed for an islanded system that takes a sudden load step, from the aggregate inertia, governor droop and '
        + 'governor time constant the caller supplies.',
      basis: 'swing equation and droop governor (Kundur, Power System Stability and Control, sections 3.9 and 11.1), as ported by digitalmodel',
      example: 'An islanded 100 MVA system with an aggregate inertia constant of 5 s, 5 % droop and a 0.5 s governor time '
        + 'constant takes a 10 MW load step with 20 MW of spinning reserve. What are the initial RoCoF, the frequency nadir '
        + 'and the settling time?',
    },
  },
};
