'use strict';

// Port of digitalmodel.process_piping.line_sizing.size_line (through evaluate_line, _isothermal_outlet and
// infrastructure.utils.pipe_friction.swamee_jain_friction_factor), with the same order of arithmetic.
// The bore table is materials.line_pipe NPS_OD_IN and SCHEDULE_WT_IN (ASME B36.10M), copied value for value.
// Left out: digitalmodel's pressure_design option (B31.3 pressure wall for each candidate). The tool names it as a limit.
// Unlike digitalmodel, both gas branches use the subcritical isothermal solution for velocity and pressure limits.
// Schedule 10 is refused below NPS 14, where the table lacks those walls.
const { RefusedInput } = require('./common');
const { validate } = require('../validate');

const IN_TO_M = 0.0254;
const GRAVITY_M_S2 = 9.80665; // standard gravity, as in digitalmodel
const LB_FT3_PER_KG_M3 = 16.01846337396; // kg/m3 per lb/ft3, as in digitalmodel
const FT_TO_M = 0.3048;

/* eslint-disable object-curly-newline */
const NPS_OD_IN = {
  0.125: 0.405, 0.25: 0.54, 0.375: 0.675, 0.5: 0.84, 0.75: 1.05, 1: 1.315, 1.25: 1.66, 1.5: 1.9,
  2: 2.375, 2.5: 2.875, 3: 3.5, 3.5: 4.0, 4: 4.5, 5: 5.563, 6: 6.625, 8: 8.625,
  10: 10.75, 12: 12.75, 14: 14.0, 16: 16.0, 18: 18.0, 20: 20.0, 22: 22.0, 24: 24.0,
  26: 26.0, 28: 28.0, 30: 30.0, 32: 32.0, 34: 34.0, 36: 36.0, 38: 38.0, 40: 40.0,
  42: 42.0, 44: 44.0, 46: 46.0, 48: 48.0, 52: 52.0, 56: 56.0, 60: 60.0, 64: 64.0,
  68: 68.0, 72: 72.0, 76: 76.0, 80: 80.0,
};
const SCHEDULE_WT_IN = {
  0.125: { 'SCH 40': 0.068, 'STD': 0.068, 'SCH 80': 0.095, 'XS': 0.095 },
  0.25: { 'SCH 40': 0.088, 'STD': 0.088, 'SCH 80': 0.119, 'XS': 0.119 },
  0.375: { 'SCH 40': 0.091, 'STD': 0.091, 'SCH 80': 0.126, 'XS': 0.126 },
  0.5: { 'SCH 40': 0.109, 'STD': 0.109, 'SCH 80': 0.147, 'XS': 0.147, 'SCH 160': 0.188, 'XXS': 0.294 },
  0.75: { 'SCH 40': 0.113, 'STD': 0.113, 'SCH 80': 0.154, 'XS': 0.154, 'SCH 160': 0.219, 'XXS': 0.308 },
  1: { 'SCH 40': 0.133, 'STD': 0.133, 'SCH 80': 0.179, 'XS': 0.179, 'SCH 160': 0.25, 'XXS': 0.358 },
  1.25: { 'SCH 40': 0.14, 'STD': 0.14, 'SCH 80': 0.191, 'XS': 0.191, 'SCH 160': 0.25, 'XXS': 0.382 },
  1.5: { 'SCH 40': 0.145, 'STD': 0.145, 'SCH 80': 0.2, 'XS': 0.2, 'SCH 160': 0.281, 'XXS': 0.4 },
  2: { 'SCH 40': 0.154, 'STD': 0.154, 'SCH 80': 0.218, 'XS': 0.218, 'SCH 160': 0.344, 'XXS': 0.436 },
  2.5: { 'SCH 40': 0.203, 'STD': 0.203, 'SCH 80': 0.276, 'XS': 0.276, 'SCH 160': 0.375, 'XXS': 0.552 },
  3: { 'SCH 40': 0.216, 'STD': 0.216, 'SCH 80': 0.3, 'XS': 0.3, 'SCH 160': 0.438, 'XXS': 0.6 },
  3.5: { 'SCH 40': 0.226, 'STD': 0.226, 'SCH 80': 0.318, 'XS': 0.318, 'XXS': 0.636 },
  4: { 'SCH 40': 0.237, 'STD': 0.237, 'SCH 80': 0.337, 'XS': 0.337, 'SCH 120': 0.438, 'SCH 160': 0.531, 'XXS': 0.674 },
  5: { 'SCH 40': 0.258, 'STD': 0.258, 'SCH 80': 0.375, 'XS': 0.375, 'SCH 120': 0.5, 'SCH 160': 0.625, 'XXS': 0.75 },
  6: { 'SCH 40': 0.28, 'STD': 0.28, 'SCH 80': 0.432, 'XS': 0.432, 'SCH 120': 0.562, 'SCH 160': 0.719, 'XXS': 0.864 },
  8: { 'SCH 20': 0.25, 'SCH 30': 0.277, 'SCH 40': 0.322, 'STD': 0.322, 'SCH 60': 0.406, 'SCH 80': 0.5, 'XS': 0.5, 'SCH 100': 0.594, 'SCH 120': 0.719, 'SCH 140': 0.812, 'XXS': 0.875, 'SCH 160': 0.906 },
  10: { 'SCH 20': 0.25, 'SCH 30': 0.307, 'SCH 40': 0.365, 'STD': 0.365, 'SCH 60': 0.5, 'XS': 0.5, 'SCH 80': 0.594, 'SCH 100': 0.719, 'SCH 120': 0.844, 'SCH 140': 1.0, 'XXS': 1.0, 'SCH 160': 1.125 },
  12: { 'SCH 20': 0.25, 'SCH 30': 0.33, 'STD': 0.375, 'SCH 40': 0.406, 'XS': 0.5, 'SCH 60': 0.562, 'SCH 80': 0.688, 'SCH 100': 0.844, 'SCH 120': 1.0, 'XXS': 1.0, 'SCH 140': 1.125, 'SCH 160': 1.312 },
  14: { 'SCH 10': 0.25, 'SCH 20': 0.312, 'SCH 30': 0.375, 'STD': 0.375, 'SCH 40': 0.438, 'XS': 0.5, 'SCH 60': 0.594, 'SCH 80': 0.75, 'SCH 100': 0.938, 'SCH 120': 1.094, 'SCH 140': 1.25, 'SCH 160': 1.406 },
  16: { 'SCH 10': 0.25, 'SCH 20': 0.312, 'SCH 30': 0.375, 'STD': 0.375, 'SCH 40': 0.5, 'XS': 0.5, 'SCH 60': 0.656, 'SCH 80': 0.844, 'SCH 100': 1.031, 'SCH 120': 1.219, 'SCH 140': 1.438, 'SCH 160': 1.594 },
  18: { 'SCH 10': 0.25, 'SCH 20': 0.312, 'STD': 0.375, 'SCH 30': 0.438, 'XS': 0.5, 'SCH 40': 0.562, 'SCH 60': 0.75, 'SCH 80': 0.938, 'SCH 100': 1.156, 'SCH 120': 1.375, 'SCH 140': 1.562, 'SCH 160': 1.781 },
  20: { 'SCH 10': 0.25, 'SCH 20': 0.375, 'STD': 0.375, 'SCH 30': 0.5, 'XS': 0.5, 'SCH 40': 0.594, 'SCH 60': 0.812, 'SCH 80': 1.031, 'SCH 100': 1.281, 'SCH 120': 1.5, 'SCH 140': 1.75, 'SCH 160': 1.969 },
  22: { 'SCH 10': 0.25, 'SCH 20': 0.375, 'STD': 0.375, 'SCH 30': 0.5, 'XS': 0.5, 'SCH 60': 0.875, 'SCH 80': 1.125, 'SCH 100': 1.375, 'SCH 120': 1.625, 'SCH 140': 1.875, 'SCH 160': 2.125 },
  24: { 'SCH 10': 0.25, 'SCH 20': 0.375, 'STD': 0.375, 'XS': 0.5, 'SCH 30': 0.562, 'SCH 40': 0.688, 'SCH 60': 0.969, 'SCH 80': 1.219, 'SCH 100': 1.531, 'SCH 120': 1.812, 'SCH 140': 2.062, 'SCH 160': 2.344 },
  26: { 'SCH 10': 0.312, 'STD': 0.375, 'SCH 20': 0.5, 'XS': 0.5 },
  28: { 'SCH 10': 0.312, 'STD': 0.375, 'SCH 20': 0.5, 'XS': 0.5, 'SCH 30': 0.625 },
  30: { 'SCH 10': 0.312, 'STD': 0.375, 'SCH 20': 0.5, 'XS': 0.5, 'SCH 30': 0.625 },
  32: { 'SCH 10': 0.312, 'STD': 0.375, 'SCH 20': 0.5, 'XS': 0.5, 'SCH 30': 0.625, 'SCH 40': 0.688 },
  34: { 'SCH 10': 0.312, 'STD': 0.375, 'SCH 20': 0.5, 'XS': 0.5, 'SCH 30': 0.625, 'SCH 40': 0.688 },
  36: { 'SCH 10': 0.312, 'STD': 0.375, 'SCH 20': 0.5, 'XS': 0.5, 'SCH 30': 0.625, 'SCH 40': 0.75 },
  42: { 'STD': 0.375, 'XS': 0.5 },
  48: { 'STD': 0.375, 'XS': 0.5 },
};
/* eslint-enable object-curly-newline */

const CITATIONS = {
  hydraulics: {
    code_id: 'pipe-flow', publisher: 'Public engineering references', revision: '2026-11-02',
    section: 'Continuity; Darcy-Weisbach; Swamee-Jain 1976; integrated isothermal momentum',
    note: 'Locator as cited by digitalmodel process_piping.line_sizing; no standard table is reproduced.',
  },
  erosion: {
    code_id: 'api-rp-14e', publisher: 'API', revision: '1991', section: 'Fifth edition, 2.5(a), eq. (2.14)',
    note: 'Locator as cited by digitalmodel process_piping.line_sizing; the constant C is the user\'s.',
  },
};

const num = (description, extra = {}) => ({ type: 'number', description, ...extra });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['phase', 'flow_m3_s', 'density_kg_m3', 'length_m', 'roughness_m', 'velocity_limit_m_s'],
  properties: {
    phase: { type: 'string', enum: ['liquid', 'gas', 'two_phase'], },
    flow_m3_s: num('Actual [m3/s]', { exclusiveMinimum: 0 }),
    density_kg_m3: num('[kg/m3]', { exclusiveMinimum: 0 }),
    viscosity_pa_s: num('[Pa s]', { exclusiveMinimum: 0 }),
    length_m: num('[m]', { minimum: 0 }),
    roughness_m: num('[m]', { minimum: 0 }),
    fittings_k: num('[dimensionless]', { minimum: 0 }),
    elevation_change_m: num('[m]'),
    inlet_pressure_pa_abs: num('[Pa]', { exclusiveMinimum: 0 }),
    erosional_c_us: num('US customary [ft/s (lb/ft3)^0.5]', { exclusiveMinimum: 0 }),
    erosional_c_basis: { type: 'string', maxLength: 300 },
    velocity_limit_m_s: num('[m/s]', { exclusiveMinimum: 0 }),
    schedules: {
      type: 'array', minItems: 1, maxItems: 12, description: 'Default "40"', items: { type: 'string', maxLength: 12 },
    },
    candidate_nps: {
      type: 'array', minItems: 1, maxItems: 60, description: '[in]', items: { type: 'number', exclusiveMinimum: 0 },
    },
    maximum_pressure_drop_pa: num('[Pa]', { exclusiveMinimum: 0 }),
  },
};

/** Phase requirements and catalogue labels for an inputSchema-validated JSON object. */
function crossCheck(a) {
  if (a.phase !== 'two_phase' && a.viscosity_pa_s === undefined) return `viscosity_pa_s is required for ${a.phase}`;
  if (a.phase === 'two_phase') {
    if (a.erosional_c_us === undefined) return 'erosional_c_us is required for two_phase';
    if (a.erosional_c_basis === undefined || !a.erosional_c_basis.trim()) return 'erosional_c_basis is required for two_phase: two-phase C choice requires a basis';
    if (a.maximum_pressure_drop_pa !== undefined) return 'maximum_pressure_drop_pa is not taken for two_phase: two-phase pressure-drop sizing is outside the velocity-only model';
  }
  if (a.erosional_c_basis !== undefined) {
    const basis = a.erosional_c_basis.trim();
    // A standalone scalar, date, time or ISO duration is not a reason for choosing C.
    const placeholder = /^(?:true|false|none|null|nan|nat|[+-]?infinity|masked)$/i.test(basis);
    const scalar = /\d/.test(basis) && /^(?:[0-9TZEij:+.()\s-]+|P[0-9YMWDTHS.]+)$/i.test(basis);
    if (!/\p{L}/u.test(basis) || placeholder || scalar) {
      return 'erosional_c_basis must explain the choice of C in words';
    }
  }
  if (a.schedules?.some(x => !/^(?:SCH [0-9]+|STD|XS|XXS)$/.test(scheduleKey(x)))) {
    return 'schedules must contain schedule numbers (such as 40 or SCH 40), STD, XS or XXS';
  }
  if (a.phase === 'gas') {
    if (a.inlet_pressure_pa_abs === undefined) return 'inlet_pressure_pa_abs is required for gas';
    if ((a.elevation_change_m || 0) !== 0) return 'gas model is horizontal; nonzero elevation_change_m is outside scope';
  }
  return null;
}

/** The table key of a schedule label: '40' and 'SCH40' read as 'SCH 40' (line_pipe.wt_for_schedule). */
function scheduleKey(schedule, table = {}) {
  let key = schedule.trim().toUpperCase();
  if (!(key in table)) {
    if (/^[0-9]+$/.test(key)) key = `SCH ${key}`;
    else if (key.startsWith('SCH') && key !== 'SCH' && !key.includes(' ')) key = `SCH ${key.slice(3).trim()}`;
  }
  return key;
}

/** Wall thickness (in) of a catalogue NPS and schedule, or null when not tabulated (line_pipe.wt_for_schedule). */
function wallIn(nps, schedule) {
  const table = SCHEDULE_WT_IN[String(nps)];
  if (!table) return null;
  const key = scheduleKey(schedule, table);
  return key in table ? table[key] : null;
}

// Schedule 10 is held only from NPS 14 (digitalmodel materials.line_pipe), while thinner Schedule 10 walls of smaller sizes
// are sold, so a search below NPS 14 could pass over a smaller line. It is refused there before any size is tried.
const SCH10_FROM_NPS = 14;

/** Darcy f: 64/Re below 2300, else Swamee and Jain (1976). */
function swameeJain(reynolds, rr) {
  if (!(Number.isFinite(reynolds) && reynolds > 0)) throw new RefusedInput('reynolds must be finite and > 0');
  if (reynolds < 2300) return 64.0 / reynolds;
  return 0.25 / Math.log10(rr / 3.7 + 5.74 / reynolds ** 0.9) ** 2;
}

/** Subcritical root of p1² - p2² = G² (p1/rho1) (R + 2 ln(p1/p2)) by bisection (_isothermal_outlet). */
function isothermalOutlet(p1, density, velocity, resistance) {
  const massFlux = density * velocity;
  const b = massFlux * massFlux * (p1 / density);
  const p1Squared = p1 * p1;
  if (!Number.isFinite(p1Squared) || !Number.isFinite(b)) throw new RefusedInput('isothermal pressure terms overflowed a float');
  if (!p1Squared || !b) throw new RefusedInput('isothermal pressure terms underflowed a float');
  const critical = Math.sqrt(b);
  if (critical >= p1) throw new RefusedInput('inlet reaches isothermal choking; increase candidate size');
  const residual = p2 => p1Squared - p2 * p2 - b * (resistance + 2 * Math.log(p1 / p2));
  if (residual(critical) <= 0) throw new RefusedInput('requested flow is choked or has no subcritical isothermal solution');
  let lo = critical;
  let hi = p1;
  for (let i = 0; i < 100; i += 1) {
    const mid = (lo + hi) / 2;
    if (residual(mid) > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function finite(name, value) {
  if (!Number.isFinite(value)) {
    throw new RefusedInput(`${name} overflowed a float; check flow, length, K, elevation, density, viscosity and C`);
  }
}

/** One flow validated by inputSchema and crossCheck, a positive NPS, a matched schedule and its catalogue wall in metres. */
function evaluateLine(a, nps, schedule, wallM) {
  const wall = wallM;
  const diameter = NPS_OD_IN[String(nps)] * IN_TO_M - 2 * wall;
  const limit = a.velocity_limit_m_s;
  const density = a.density_kg_m3;
  let velocity = 4 * a.flow_m3_s / (Math.PI * diameter ** 2);
  const notes = [];
  const base = { nps, schedule, inner_diameter_m: diameter, wall_thickness_m: wall };
  if (a.phase === 'two_phase') {
    const densityUs = density / LB_FT3_PER_KG_M3;
    if (!densityUs) throw new RefusedInput('density_kg_m3 underflows in the erosional velocity check');
    const erosional = FT_TO_M * a.erosional_c_us / Math.sqrt(densityUs);
    notes.push(a.erosional_c_basis, 'Two-phase pressure drop is not calculated; no slip, solids or erosion-corrosion model.');
    const r = {
      ...base, velocity_m_s: velocity, reynolds: null, regime: 'not_calculated', friction_factor: null,
      pressure_drop_pa: null, outlet_pressure_pa_abs: null, flow_method: 'homogeneous_velocity_only',
      velocity_limit_m_s: limit, erosional_velocity_m_s: erosional,
    };
    ['velocity_m_s', 'erosional_velocity_m_s'].forEach(k => finite(k, r[k]));
    return { r, ok: velocity <= Math.min(limit, erosional), notes, citations: [CITATIONS.hydraulics, CITATIONS.erosion] };
  }
  const reynolds = density * velocity * diameter / a.viscosity_pa_s;
  const rr = a.roughness_m / diameter;
  if (rr > 0.01) throw new RefusedInput('relative roughness exceeds Swamee-Jain screening range .01');
  const friction = swameeJain(reynolds, rr);
  const regime = reynolds < 2300 ? 'laminar' : (reynolds < 5000 ? 'transitional' : 'turbulent');
  if (regime === 'transitional') notes.push('Transition-band friction is approximate; detailed hydraulic verification required.');
  if (reynolds > 3e8) throw new RefusedInput('Re exceeds Swamee-Jain validity range 3e8');
  if (reynolds >= 5000 && rr < 1e-6) notes.push('Hydraulically smooth approximation outside stated relative-roughness fit range.');
  const resistance = friction * a.length_m / diameter + (a.fittings_k || 0);
  const velocitySquared = velocity * velocity;
  finite('velocity squared', velocitySquared);
  let dp = resistance * density * velocitySquared / 2;
  finite('pressure_drop_pa', dp);
  if (!velocitySquared) throw new RefusedInput('velocity squared underflows a float');
  let p2 = null;
  let integratedDrop = null;
  let method = 'darcy_weisbach';
  if (a.phase === 'liquid') {
    dp += density * GRAVITY_M_S2 * (a.elevation_change_m || 0);
  } else {
    const p1 = a.inlet_pressure_pa_abs;
    // The 10% switch affects only the reported pressure fields. Both limits use the same subcritical root.
    const integratedP2 = isothermalOutlet(p1, density, velocity, resistance);
    integratedDrop = p1 - integratedP2;
    if (dp / p1 > 0.10) {
      p2 = integratedP2;
      dp = integratedDrop;
      method = 'isothermal';
    } else {
      p2 = p1 - dp;
      method = 'inlet_density';
    }
    velocity *= p1 / integratedP2;
    if (velocity >= Math.sqrt(p1 / density)) throw new RefusedInput('gas outlet reaches isothermal choking; increase candidate size');
    notes.push('Constant T/Z, horizontal gas; flow is actual at inlet; outlet velocity reported.');
    if (a.fittings_k) notes.push('K is distributed equivalent resistance; local fitting choking is not resolved.');
  }
  const r = {
    ...base, velocity_m_s: velocity, reynolds, regime, friction_factor: friction, pressure_drop_pa: dp,
    outlet_pressure_pa_abs: p2, flow_method: method, velocity_limit_m_s: limit, erosional_velocity_m_s: null,
  };
  ['velocity_m_s', 'reynolds', 'friction_factor', 'pressure_drop_pa'].forEach(k => finite(k, r[k]));
  if (p2 !== null) finite('outlet_pressure_pa_abs', p2);
  return { r, ok: velocity <= limit, notes, citations: [CITATIONS.hydraulics], budgetDrop: integratedDrop ?? dp };
}

const fmt = x => String(x);

/** Accept the public JSON domain, including for callers outside the MCP handler. */
function compute(a) {
  const problem = validate(inputSchema, a) || crossCheck(a);
  if (problem) throw new RefusedInput(problem);
  const schedules = a.schedules === undefined ? ['40'] : a.schedules;
  const budget = a.maximum_pressure_drop_pa;
  const sizes = a.candidate_nps === undefined ? Object.keys(NPS_OD_IN).map(Number) : a.candidate_nps;
  const sch10 = schedules.filter(x => scheduleKey(x) === 'SCH 10');
  const below = sizes.filter(x => x < SCH10_FROM_NPS);
  if (sch10.length && below.length) {
    throw new RefusedInput(`Schedule 10 is held only for NPS 14 to 36 here; smaller Schedule 10 sizes exist but are not held, so the `
      + `smallest line could be missed. Give candidate_nps of 14 and above, or drop "${sch10[0]}" from schedules.`);
  }
  const rejected = [];
  const skipped = [];
  for (const nps of [...new Set(sizes)].sort((x, y) => x - y)) {
    const candidates = [];
    for (const schedule of schedules) {
      const w = wallIn(nps, schedule);
      if (w !== null) candidates.push([w * IN_TO_M, schedule]);
      else skipped.push(`NPS ${fmt(nps)} (${schedule})`);
    }
    candidates.sort((x, y) => (x[0] - y[0]) || (x[1] < y[1] ? -1 : (x[1] > y[1] ? 1 : 0)));
    for (const [wall, schedule] of candidates) {
      let out;
      try {
        out = evaluateLine(a, nps, schedule, wall);
      } catch (error) {
        if (!(error instanceof RefusedInput)) throw error;
        rejected.push(`${fmt(nps)}/${schedule}: ${error.message}`);
        continue;
      }
      if (out.ok && (budget === undefined || out.budgetDrop <= budget)) {
        return finish(a, out, skipped);
      }
      rejected.push(`${fmt(nps)}/${schedule}: velocity or pressure budget exceeded`);
    }
  }
  throw new RefusedInput(`no candidate meets supplied criteria; ${rejected.join('; ')}. Raise velocity_limit_m_s or `
    + 'maximum_pressure_drop_pa, or widen candidate_nps or schedules.');
}

const MAX_SKIPPED_LISTED = 10;

/** Validated inputs, the passing evaluateLine result and skipped catalogue labels in search order. */
function finish(a, { r, notes, citations, budgetDrop }, skipped = []) {
  const warnings = [...notes];
  if (r.flow_method === 'inlet_density') {
    warnings.push(`The integrated isothermal pressure drop is ${Math.round(budgetDrop).toLocaleString('en-US')} Pa. `
      + 'Outlet velocity and any pressure budget use the integrated solution. Both pressure fields are inlet-density estimates.');
  }
  if (skipped.length) {
    const more = skipped.length > MAX_SKIPPED_LISTED ? ` and ${skipped.length - MAX_SKIPPED_LISTED} more` : '';
    warnings.push(`Sizes not held, so not tried: ${skipped.slice(0, MAX_SKIPPED_LISTED).join(', ')}${more}. The choice is the smallest `
      + 'size held in the tool\'s table (the digitalmodel subset of ASME B36.10M); check the standard for a smaller line.');
  }
  if (r.nps === 3.5 && scheduleKey(r.schedule) === 'XXS') {
    warnings.push('NPS 3.5 XXS is held in the digitalmodel table, but its listing in ASME B36.10M is not confirmed here; '
      + 'confirm that the size is obtainable.');
  }
  if (a.phase === 'two_phase' && r.erosional_velocity_m_s < r.velocity_limit_m_s) {
    warnings.push('The API RP 14E erosional velocity is below velocity_limit_m_s and governs the choice.');
  }
  return {
    result: r,
    method: 'The smallest catalogue NPS that meets the velocity limit and any pressure-drop budget (the returned line meets them); at each NPS the '
      + 'thinner tabulated schedule is tried first. Bore D = OD - 2 t from ASME B36.10M. V = 4 Q / (π D²), Re = ρ V D / μ. Darcy f = '
      + '64/Re below Re 2300, else Swamee and Jain (1976). Δp = (f L / D + K) ρ V² / 2, plus ρ g Δz for liquid. '
      + 'For gas, solve p1² - p2² = G² (p1/ρ1)(f L/D + K + 2 ln(p1/p2)) for the subcritical isothermal outlet pressure p2. '
      + 'Both branches check and report outlet velocity V p1/p2 and compare p1 - p2 with any budget. The pressure fields show '
      + 'inlet-density estimates when Δp / p1 <= 0.10 and integrated pressures otherwise. '
      + 'Two-phase: homogeneous velocity against the limit and the API RP 14E erosional velocity '
      + 'Ve = 0.3048 C / sqrt(ρ / 16.01846), C in US customary units of ft/s (lb/ft³)^0.5. Two-phase pressure drop is not calculated.',
    references: [
      'Darcy-Weisbach and continuity as implemented by digitalmodel process_piping.line_sizing',
      'Swamee and Jain (1976), J. Hydraulics Div. 102(5), 657-664, doi:10.1061/JYCEAJ.0004542',
      'Isothermal gas flow, fluids 1.3.1 fluids.compressible.isothermal_gas (equation form), as cited by digitalmodel',
      'API RP 14E (1991), 2.5(a), eq. (2.14), erosional velocity, as cited by digitalmodel',
      'ASME B36.10M pipe outside diameters and schedule walls, as tabulated in digitalmodel materials.line_pipe',
    ],
    citations,
    assumptions: [
      'Screening only. The velocity limit, roughness, fitting K, pressure budget and the erosional constant C are the user\'s; '
        + 'the tool has no service table.',
      'Flow is the actual volume at inlet (gas) or mixture (two-phase) conditions. Constant viscosity, temperature and Z for gas.',
      'The bore is the nominal catalogue bore. No material grade, pressure rating or B31.3 wall adequacy is checked.',
    ],
    validity_range: [
      'Swamee-Jain screening bounds from digitalmodel: 5000 <= Re <= 3e8 and 1e-6 <= ε/D <= 0.01. The upper Re bound is assumed. '
        + 'Re 2300 to below 5000 is transitional. ε/D above 0.01 and Re above 3e8 are refused.',
      'Gas: horizontal line only; inlet or outlet isothermal choking is refused; local fitting choking is not resolved.',
      'Two-phase: no slip, slugging, solids, flashing or erosion-corrosion model; two-phase pressure drop is not calculated.',
    ],
    warnings,
  };
}

const EXAMPLE = {
  phase: 'liquid', flow_m3_s: 0.01, density_kg_m3: 998, viscosity_pa_s: 0.001, length_m: 100,
  roughness_m: 0.000045, velocity_limit_m_s: 3.048,
};

module.exports = {
  name: 'line_sizing',
  title: 'Line sizing',
  description: 'Smallest held B36.10M NPS/schedule within velocity, pressure-drop and RP 14E erosional limits.',
  listDescription: 'Pipe size by velocity limit.',
  inputSchema,
  crossCheck,
  compute,
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  portedFrom: ['digitalmodel.process_piping.line_sizing.size_line'],
  source: 'mcp-server/tools/line-sizing.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The tool example worked by hand: NPS 2-1/2 Sch 40 (bore 2.469 in) gives 0.01 / (π 0.062713² / 4) = 3.237 m/s, above '
        + '3.048 m/s; NPS 3 Sch 40 (bore 3.068 in = 0.077927 m) gives 2.0967 m/s, Re = 163,062, Swamee-Jain f = 0.019683 and '
        + 'Δp = f 100 / D ρ V² / 2 = 55,407 Pa. This water case matches digitalmodel process_piping.line_sizing.size_line. '
        + 'No published worked example is pinned.',
    },
    known_limits: [
      'digitalmodel\'s pressure_design (the B31.3 pressure wall of each candidate) and minimum_wall_m options are not ported: check the wall of the chosen size separately, for example with pipe_wall_thickness.',
      'Velocity limit, roughness, fitting K and the API RP 14E constant C are the user\'s; no service velocity table is held.',
      'Horizontal gas assumes constant temperature and Z. Both limits use the integrated outlet pressure even when the pressure fields show inlet-density estimates. Two-phase pressure drop can be large and is not calculated.',
      'Sizes and schedules are the digitalmodel subset of ASME B36.10M. Schedule 10 is held only from NPS 14 and refused below it. Warnings list the first ten skipped size and schedule pairs and count the rest.',
      'Swamee-Jain is a fit to Colebrook-White; between Re 2300 and 5000 the friction factor is uncertain.',
    ],
  },
  catalog: {
    label: { text: 'line sizing', intro: 'pick a pipe size for a liquid, gas or two-phase line' },
    page: {
      summary: 'The smallest nominal pipe size and schedule held in the tool\'s ASME B36.10M table (the digitalmodel subset) that meets a velocity limit, an optional pressure-drop budget '
        + 'and, for two-phase flow, the API RP 14E erosional velocity, with velocity, Reynolds number, friction factor and pressure drop '
        + 'of the chosen line. Screening only.',
      basis: 'Continuity, Darcy-Weisbach with Swamee and Jain (1976), isothermal gas flow and API RP 14E eq. (2.14) as implemented by digitalmodel',
      example: 'Water of density 998 kg per cubic metre and viscosity 0.001 Pa s flows at 0.01 cubic metres per second through 100 m of '
        + 'steel pipe with roughness 0.000045 m. Which nominal size keeps the velocity within 3.048 m/s, and what is the '
        + 'pressure drop?',
    },
  },
};
