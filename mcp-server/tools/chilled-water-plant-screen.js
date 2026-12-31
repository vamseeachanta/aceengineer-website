'use strict';

// Chilled-water plant and loop sizing screen for a data-center hall: flow, chiller and pump counts, pipe bores,
// pump head and power. Port of digitalmodel.thermal.chilled_water_plant.chilled_water_plant_screen (#8049 and
// #8132, part of digitalmodel#8043), with the same order of arithmetic. Water properties are the NIST rows that
// digitalmodel holds; every design limit (velocity, bores, roughness, fittings, fixed head, efficiency) is a caller input.

const { RefusedInput } = require('./common');
const { ulp } = require('../numeric');

const GRAVITY = 9.80665; // standard gravity (CGPM 1901)
const US_GALLON_M3 = 3.785411784e-3; // exact by definition (231 cubic inches)
const LAMINAR_RE = 2300.0;
const TURBULENT_RE = 4000.0;
const REDUNDANCY = ['N', 'N+1', '2N'];
const MAX_UNITS = 1000;

// (T degC, density kg/m3, cp J/(g K), dynamic viscosity Pa s): NIST WebBook, water, isobar 0.101325 MPa, as held by
// digitalmodel thermal.chilled_water_plant.NIST_WATER_ISOBAR_0101325_MPA.
const NIST_WATER = [
  [5.0, 999.967, 4.20504, 0.00151817],
  [6.0, 999.943, 4.20275, 0.00147148],
  [7.0, 999.904, 4.20063, 0.00142704],
  [8.0, 999.851, 4.19867, 0.00138472],
  [9.0, 999.784, 4.19685, 0.00134438],
  [10.0, 999.702, 4.19516, 0.00130590],
  [11.0, 999.608, 4.19360, 0.00126915],
  [12.0, 999.500, 4.19216, 0.00123404],
  [13.0, 999.380, 4.19082, 0.00120047],
  [14.0, 999.247, 4.18959, 0.00116834],
  [15.0, 999.103, 4.18846, 0.00113757],
];
const WATER_SOURCE = 'NIST Chemistry WebBook SRD 69, Thermophysical Properties of Fluid Systems, '
  + 'water, isobar 0.101325 MPa, 5 to 15 degC (retrieved 2026-12-26)';

// chilled_water_plant.FLOW_CHECK
const FLOW_CHECK = 'Evaporator mass flow only: LBNL Buildings v12.0.0, EnergyPlus '
  + 'IndirectAbsorptionChiller.dat, columns 2-5 at 25800 and 26400 s '
  + '(lines 446 and 456).'; // the engine string also carries the server notice, which the report prints once

// Python str() of a float: shortest digits, '.0' on whole numbers, exponent form below 1e-4 and from 1e16.
function pyFloat(x) {
  const [mant, expText] = x.toExponential().split('e');
  const e = Number(expText);
  if (e < -4 || e >= 16) return `${mant}e${e < 0 ? '-' : '+'}${String(Math.abs(e)).padStart(2, '0')}`;
  return Number.isInteger(x) ? x.toFixed(1) : String(x);
}

// Python format(x, '.6g').
function pyG6(x) {
  const [mant, expText] = x.toExponential(5).split('e');
  const e = Number(expText);
  const strip = t => (t.includes('.') ? t.replace(/0+$/, '').replace(/\.$/, '') : t);
  if (e < -4 || e >= 6) return `${strip(mant)}e${e < 0 ? '-' : '+'}${String(Math.abs(e)).padStart(2, '0')}`;
  return strip(x.toFixed(Math.max(0, 5 - e)));
}

// float(count * Decimal(str(u))): the exact decimal product, rounded once to a double.
function decimalTimes(count, u) {
  const [mant, expText] = u.toExponential().split('e');
  const [whole, frac = ''] = mant.split('.');
  const digits = BigInt(whole + frac) * BigInt(count);
  return Number(`${digits}e${Number(expText) - frac.length}`);
}

const positive = (max, description) => ({ type: 'number', exclusiveMinimum: 0, maximum: max, description });
const nonNegative = (max, description) => ({ type: 'number', minimum: 0, maximum: max, description });

// One pipe leg; main and branch share it (one $defs entry in tools/list).
const legSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['length_m'],
  properties: {
    length_m: positive(100000, 'Supply + return [m]'),
    roughness_m: nonNegative(0.01, 'Colebrook-White [m]'),
    friction_factor: positive(1, 'Darcy f [-]'),
    minor_loss_k: nonNegative(10000, '[-]'),
  },
};
legSchema.required = ['length_m', 'minor_loss_k'];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['it_load_kw', 'supply_c', 'return_c', 'chiller_capacity_kw', 'redundancy', 'pump_capacity_m3_s',
    'velocity_limit_m_s', 'candidate_bores_m', 'main', 'fixed_head_m', 'pump_efficiency'],
  properties: {
    it_load_kw: positive(1e6, 'IT plus other [kW]'),
    supply_c: { type: 'number', minimum: 5, maximum: 15, description: '[degC]' },
    return_c: { type: 'number', minimum: 5, maximum: 15, description: '[degC]' },
    chiller_capacity_kw: positive(1e6, '[kW]'),
    redundancy: { enum: REDUNDANCY },
    pump_capacity_m3_s: positive(100, '[m3/s]'),
    velocity_limit_m_s: positive(10, '[m/s]'),
    candidate_bores_m: { type: 'array', minItems: 1, maxItems: 30, items: positive(5, '[m]') },
    main: legSchema,
    branch: legSchema,
    branch_flow_fraction: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: '[-]' },
    fixed_head_m: nonNegative(1000, '[m]'),
    pump_efficiency: positive(1, '[-]'),
  },
};


function crossCheck(a) {
  if (!(a.return_c > a.supply_c)) return `return_c: must be above supply_c (${a.supply_c})`;
  if ((a.branch === undefined) !== (a.branch_flow_fraction === undefined)) {
    return 'branch_flow_fraction: give it with branch, and only with branch';
  }
  for (const name of ['main', 'branch']) {
    const leg = a[name];
    if (leg === undefined) continue;
    if ((leg.roughness_m === undefined) === (leg.friction_factor === undefined)) {
      return `${name}: give one of roughness_m or friction_factor`;
    }
    // Colebrook-White in digitalmodel takes k/D below 0.1; the smallest bore bounds every pick.
    if (leg.roughness_m !== undefined && !(leg.roughness_m / Math.min(...a.candidate_bores_m) < 0.1)) {
      return `${name}.roughness_m: must be below 0.1 times the smallest candidate bore`;
    }
  }
  const load = a.it_load_kw;
  if (load / a.chiller_capacity_kw > MAX_UNITS) {
    return `chiller_capacity_kw: the load needs more than ${MAX_UNITS} chillers; use a larger unit`;
  }
  return null;
}

// chilled_water_plant.water_properties: linear between the NIST rows.
function waterProperties(t) {
  let lo;
  let hi;
  for (let i = 0; i < NIST_WATER.length - 1; i += 1) {
    [lo, hi] = [NIST_WATER[i], NIST_WATER[i + 1]];
    if (lo[0] <= t && t <= hi[0]) break;
  }
  let rho;
  let cp;
  let mu;
  if (t === lo[0]) [, rho, cp, mu] = lo;
  else if (t === hi[0]) [, rho, cp, mu] = hi;
  else {
    const w = (t - lo[0]) / (hi[0] - lo[0]);
    [rho, cp, mu] = [1, 2, 3].map(j => lo[j] + w * (hi[j] - lo[j]));
  }
  return {
    temperature_c: t, density_kg_m3: rho, cp_j_kgk: cp * 1000.0,
    dynamic_viscosity_pa_s: mu, kinematic_viscosity_m2_s: mu / rho,
  };
}

// chilled_water_plant.plant_count
function plantCount(load, unit, redundancy) {
  const ratio = load / unit;
  // The stated rating is multiplied before rounding; one float step at the load counts as zero when that step is
  // less than half a unit and smaller than the load.
  const step = ulp(load);
  const tolerance = step < Math.min(load, unit / 2) ? step : 0.0;
  const capacityFor = count => {
    const capacity = decimalTimes(count, unit);
    return Math.abs(capacity - load) <= tolerance ? load : capacity;
  };
  let n = Math.floor(ratio);
  if (capacityFor(n) < load) n += 1;
  const installed = { N: n, 'N+1': n + 1, '2N': 2 * n }[redundancy];
  const capacity = capacityFor(installed);
  return {
    redundancy, required: n, installed, installed_capacity: capacity,
    spare_capacity: capacity - load, spare_capacity_one_unit_out: capacityFor(installed - 1) - load,
  };
}

// chilled_water_plant.select_bore
function selectBore(q, candidates, limit) {
  const rows = candidates.map(d => [d, q / (Math.PI * (d * d) / 4.0)]).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  for (const [d, v] of rows) {
    if (v <= limit) return { status: 'sized', bore_m: d, velocity_m_s: v };
  }
  const [d, v] = rows[rows.length - 1];
  return {
    status: 'not established', bore_m: null, velocity_m_s: null,
    gap: `no candidate bore keeps ${pyG6(q)} m3/s at or below ${pyFloat(limit)} m/s `
      + `(largest ${pyFloat(d)} m gives ${pyFloat(v)} m/s)`,
  };
}

// common.hydraulics.swamee_jain_friction_factor, the Colebrook-White starting value.
function swameeJain(re, eps) {
  if (re < LAMINAR_RE) return 64.0 / re;
  return 0.25 / Math.log10(eps / 3.7 + 5.74 / re ** 0.9) ** 2;
}

// water_pipelines.rising_main.colebrook_white_friction_factor
function colebrookWhite(re, eps) {
  if (re < LAMINAR_RE) return 64.0 / re;
  let x = 1.0 / Math.sqrt(swameeJain(re, eps));
  let converged = false;
  for (let i = 0; i < 100; i += 1) {
    const xNew = -2.0 * Math.log10(eps / 3.7 + 2.51 * x / re);
    if (Math.abs(xNew - x) < 1e-13 * x) {
      x = xNew;
      converged = true;
      break;
    }
    x = xNew;
  }
  if (!converged) throw new RefusedInput('Colebrook-White iteration did not converge; give friction_factor instead');
  return 1.0 / (x * x);
}

// chilled_water_plant._pipe_loss with process_piping.hydraulics.pipe_head_loss (positive flow).
function pipeLoss(leg, q, candidates, limit, water) {
  const pick = selectBore(q, candidates, limit);
  if (pick.status !== 'sized') return { ...pick, flow_m3_s: q, head_loss_m: null };
  const d = pick.bore_m;
  const v = q / (Math.PI * d ** 2 / 4.0);
  const re = Math.abs(v) * d / water.kinematic_viscosity_m2_s;
  const velocityHead = v * v / (2.0 * GRAVITY);
  const hm = leg.minor_loss_k * velocityHead;
  const f = leg.friction_factor !== undefined ? leg.friction_factor : colebrookWhite(re, leg.roughness_m / d);
  const hf = f * leg.length_m / d * velocityHead;
  return {
    ...pick, flow_m3_s: q, reynolds: re, friction_factor: f, friction_head_m: hf, minor_head_m: hm,
    head_loss_m: hf + hm,
  };
}

function compute(a) {
  const loadKw = a.it_load_kw;
  const ts = a.supply_c;
  const tr = a.return_c;
  const water = waterProperties((ts + tr) / 2.0);
  // thermal.liquid_cooling.coolant_flow
  const dt = tr - ts;
  const m = loadKw * 1000.0 / (water.cp_j_kgk * dt);
  const q = m / water.density_kg_m3;
  const warnings = [];
  const chillers = plantCount(loadKw, a.chiller_capacity_kw, a.redundancy);
  const pumps = plantCount(q, a.pump_capacity_m3_s, a.redundancy);
  const main = pipeLoss(a.main, q, a.candidate_bores_m, a.velocity_limit_m_s, water);
  const branch = a.branch === undefined ? null
    : pipeLoss(a.branch, q * a.branch_flow_fraction, a.candidate_bores_m, a.velocity_limit_m_s, water);
  const legs = [main, branch].filter(r => r !== null);
  const lossReferences = [];
  for (const [name, spec, r] of [['main', a.main, main], ['branch', a.branch, branch]]) {
    if (r === null) continue;
    if (r.status !== 'sized') {
      warnings.push(r.gap);
      continue;
    }
    let method;
    if (spec.friction_factor !== undefined) method = `fixed f = ${pyFloat(r.friction_factor)}`;
    else method = r.reynolds < LAMINAR_RE ? '64/Re' : 'Colebrook-White';
    lossReferences.push(`${name} Darcy-Weisbach with ${method} and minor losses (process_piping.hydraulics.pipe_head_loss)`);
    if (r.reynolds >= LAMINAR_RE && r.reynolds < TURBULENT_RE) {
      warnings.push(`${name} Re ${r.reynolds.toFixed(0)} is transitional. Used ${method}.`);
    }
  }
  let head = null;
  let pumpPower;
  if (legs.every(r => r.status === 'sized')) {
    head = legs.reduce((s, r) => s + r.head_loss_m, 0) + a.fixed_head_m;
    // thermal.liquid_cooling.pump_power
    const hydraulic = water.density_kg_m3 * GRAVITY * q * head;
    pumpPower = { status: 'evaluated', hydraulic_power_w: hydraulic, shaft_power_w: hydraulic / a.pump_efficiency };
  } else {
    pumpPower = { status: 'not established', gap: 'a pipe could not be sized' };
  }
  if (head === 0) throw new RefusedInput('fixed_head_m: the pump head is zero; give the equipment head');

  return {
    result: {
      load_kw: loadKw,
      water,
      flow: {
        delta_t_k: dt, mass_flow_kg_s: m, volume_flow_l_s: q * 1000.0, volume_flow_gpm: q / US_GALLON_M3 * 60.0,
      },
      chillers,
      pumps,
      main,
      branch,
      pump_head_m: head,
      pump_power: pumpPower,
      not_established: [
        'glycol mixture properties', 'velocity limit basis (caller value)',
        'equipment pressure drops (caller fixed head)',
        'published comparison for plant counts, loop hydraulics and pump power',
      ],
    },
    method: 'Load to flow: m = Q / (cp dT), V = m / rho, with water density, cp and viscosity linear in temperature '
      + 'between the NIST WebBook rows (0.101325 MPa, 5 to 15 degC) at the mean of supply and return. Plant count: '
      + 'n = ceil(load / unit capacity) units carry the design day; N installs n, N+1 installs n + 1, 2N installs 2n; '
      + 'chillers are counted on heat load, pumps on flow. Bore: the smallest candidate whose mean velocity 4Q / (pi D^2) '
      + 'is at or below the limit. Head loss: Darcy-Weisbach (f L / D + K) V^2 / (2g), with f from Colebrook-White '
      + '(64 / Re below Re 2300) or a fixed f. Pump head: main loss, branch loss at its share of the flow and the fixed '
      + 'equipment head. Pump power: rho g Q H, and over the efficiency for the shaft.',
    references: [
      WATER_SOURCE,
      FLOW_CHECK,
      'energy balance Q = m cp dT (thermal.liquid_cooling.coolant_flow)',
      ...lossReferences,
      'pump power rho g Q H / eta (thermal.liquid_cooling.pump_power)',
    ],
    citations: [{
      code_id: 'NIST Chemistry WebBook SRD 69', publisher: 'NIST', revision: 'retrieved 2026-12-26',
      section: 'Thermophysical Properties of Fluid Systems, water (C7732185), isobar 0.101325 MPa, 5 to 15 degC',
      note: 'Water property rows as held by digitalmodel thermal.chilled_water_plant (#8049); IAPWS-95 density and cp, '
        + 'IAPWS 2008 viscosity.',
    }],
    assumptions: [
      'Steady, single-phase water at 0.101325 MPa; glycol mixtures are not covered.',
      'One main and at most one index branch; length is supply plus return.',
      'Which redundancy a site needs is the caller\'s decision; no tier rule is applied. Pumps take the chiller redundancy.',
      'it_load_kw is the whole loop load: IT plus other heat loads.',
    ],
    validity_range: [
      'Supply and return temperatures within the 5 to 15 degC NIST rows.',
      'Velocity limit, bores, roughness, fitting coefficients, fixed head and pump efficiency are caller values; '
        + 'no ASHRAE, pipe-schedule or vendor value is built in.',
    ],
    warnings,
  };
}

// Synthetic hand-check hall, the BASE case of the digitalmodel #8043 hand-check test:
// 900 kW IT plus 100 kW other load at 7 to 13 degC, 350 kW chillers N+1, fixed f = 0.02 on 200 m.
const EXAMPLE = {
  it_load_kw: 1000,
  supply_c: 7,
  return_c: 13,
  chiller_capacity_kw: 350,
  redundancy: 'N+1',
  pump_capacity_m3_s: 0.025,
  velocity_limit_m_s: 2,
  candidate_bores_m: [0.15, 0.2, 0.25],
  main: { length_m: 200, friction_factor: 0.02, minor_loss_k: 10 },
  fixed_head_m: 15,
  pump_efficiency: 0.75,
};

module.exports = {
  name: 'chilled_water_plant_screen',
  title: 'Data-center chilled-water plant and loop sizing screen',
  listTitle: 'Chilled-water plant and loop',
  description: 'Chilled-water flow (NIST water, 5 to 15 degC), chiller and pump counts, bores, pump head, power.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.thermal.chilled_water_plant.chilled_water_plant_screen'],
  source: 'mcp-server/tools/chilled-water-plant-screen.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The tool example (1000 kW, 7 to 13 degC, 350 kW chillers N+1, 0.025 m3/s pumps, 200 m main with f = 0.02 '
        + 'and K = 10, bores 0.15 / 0.2 / 0.25 m within 2 m/s, 15 m fixed head, efficiency 0.75), worked by hand: NIST water '
        + 'at 10 degC, 999.702 kg/m3 and 4195.16 J/(kg K); m = 1e6 / (4195.16 x 6) = 39.7283 kg/s, Q = 0.0397402 m3/s; '
        + '0.2 m bore at 1.26497 m/s; V^2/2g = 0.081585 m; friction 1.63169 m, fittings 0.81585 m, head 17.4475 m; '
        + 'rho g Q H = 6797.6 W, shaft 9063.5 W; 4 chillers (N+1 on ceil(1000 / 350) = 3). The tool values. '
        + 'Every other output equals digitalmodel thermal.chilled_water_plant.chilled_water_plant_screen on main (parity). '
        + 'The engine checks evaporator mass flow only against EnergyPlus data; no published worked example covers counts, '
        + 'hydraulics or pump power.',
    },
    known_limits: [
      'Water only, 5 to 15 degC; glycol loops are not covered.',
      'Velocity limit, bores, roughness, fittings, equipment head and efficiency are the caller\'s; none is built in.',
      'One main and at most one index branch; parallel circuits and pump curves are not modelled.',
      'Pumps take the chiller redundancy; the engine\'s non-IT load, pump redundancy and delta-T range are not inputs here.',
    ],
  },
  catalog: {
    label: { text: 'data-center chilled-water plant and loop sizing', intro: 'check chilled-water flow, plant count and pump head' },
    page: {
      summary: 'Chilled-water flow from the heat load and delta T, chiller and pump counts for N, N+1 or 2N, the smallest '
        + 'candidate bore within a velocity limit, Darcy-Weisbach head loss with minor losses, pump head and pump power '
        + 'for one data-center loop, with NIST water properties.',
      basis: 'energy balance, Darcy-Weisbach with Colebrook-White and NIST WebBook water properties, as ported by digitalmodel',
      example: 'A data hall rejects 1000 kW of IT and other heat load to chilled water at 7 degC supply and 13 degC '
        + 'return, on 350 kW chillers with N+1 redundancy and 0.025 m³/s pumps. The 200 m main has f = 0.02 and fittings '
        + 'K = 10, bores 0.15, 0.2 or 0.25 m within 2 m/s, and 15 m of equipment head at a pump efficiency of 0.75. What flow, '
        + 'unit counts, bore, pump head and pump power result?',
    },
  },
};
