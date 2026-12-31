'use strict';

// Port of digitalmodel.process_piping.floater_screen.line_pressure_drop, through
// process_piping.hydraulics.pipe_head_loss, water_pipelines.rising_main.colebrook_white_friction_factor
// and common.hydraulics.swamee_jain_friction_factor, with the same iteration and order of operations.
const { atMost, below } = require('../limits');
const { RefusedInput } = require('./common');

const GRAVITY_M_S2 = 9.80665; // standard gravity (CGPM 1901), as in digitalmodel
const LAMINAR_LIMIT_RE = 2300;
const TURBULENT_LIMIT_RE = 4000;

const REFERENCES = [
  'Darcy-Weisbach with Colebrook-White friction factor (process_piping.hydraulics)',
  'Swamee and Jain (1976), J. Hydraulics Div. 102(5), 657-664, doi:10.1061/JYCEAJ.0004542',
  'Laminar f = 64/Re (Hagen-Poiseuille)',
];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['flow_m3_h', 'inner_diameter_m', 'length_m', 'roughness_m', 'density_kg_m3', 'kinematic_viscosity_m2_s'],
  properties: {
    flow_m3_h: { type: 'number', exclusiveMinimum: 0, maximum: 100000, description: '[m3/h]' },
    inner_diameter_m: { type: 'number', minimum: 0.005, maximum: 5, description: '[m]' },
    length_m: { type: 'number', exclusiveMinimum: 0, maximum: 100000, description: '[m]' },
    roughness_m: { type: 'number', minimum: 0, maximum: 0.01, description: '[m]' },
    density_kg_m3: { type: 'number', minimum: 100, maximum: 2500, description: '[kg/m3]' },
    kinematic_viscosity_m2_s: { type: 'number', minimum: 1e-8, maximum: 0.01, description: '[m2/s]' },
    minor_loss_k: { type: 'number', minimum: 0, maximum: 1000, description: 'Fittings sum, default 0 [dimensionless]' },
    elevation_change_m: { type: 'number', minimum: -10000, maximum: 10000, description: 'Rise, default 0 [m]' },
    velocity_limit_m_s: { type: 'number', exclusiveMinimum: 0, maximum: 50, description: '[m/s]' },
  },
};

const unitChecks = [
  {
    field: 'flow_m3_h', unit: 'm3/h', low: 0.1, high: 20000,
    basis: 'ballast, bilge and fire-water lines on floaters carry from under 1 m3/h to a few thousand m3/h',
    hint: 'A flow in m3/s must be multiplied by 3600; one in L/s by 3.6.',
  },
  {
    field: 'inner_diameter_m', unit: 'm', low: 0.01, high: 2,
    basis: 'process and marine-system lines run from about 10 mm to 2 m bore',
    hint: 'A bore in mm must be divided by 1000.',
  },
  {
    field: 'kinematic_viscosity_m2_s', unit: 'm2/s', low: 1e-7, high: 1e-3,
    basis: 'water is about 1e-6 m2/s and heavy oils reach some 1e-3 m2/s',
    hint: 'A viscosity in cSt (mm2/s) must be multiplied by 1e-6.',
  },
];

/** Darcy f by Swamee and Jain (1976) for the non-laminar branch. */
function swameeJain(re, rr) {
  return 0.25 / Math.log10(rr / 3.7 + 5.74 / re ** 0.9) ** 2;
}

/** Darcy f by Colebrook-White, fixed-point from the Swamee-Jain start (water_pipelines.rising_main). */
function colebrookWhite(re, rr) {
  if (!(rr >= 0 && below(rr, 0.1))) throw new RefusedInput('roughness_m must be below 0.1 inner_diameter_m');
  if (re < LAMINAR_LIMIT_RE) return 64.0 / re;
  let x = 1.0 / Math.sqrt(swameeJain(re, rr));
  for (let i = 0; i < 100; i += 1) {
    const next = -2.0 * Math.log10(rr / 3.7 + 2.51 * x / re);
    if (Math.abs(next - x) < 1e-13 * x) return 1.0 / (next * next);
    x = next;
  }
  throw new RefusedInput('The Colebrook-White iteration did not converge for these inputs');
}

function headLoss(q, d, length, k, nu, friction) {
  const area = Math.PI * d ** 2 / 4.0;
  const v = q / area;
  const re = Math.abs(v) * d / nu;
  const velocityHead = v * v / (2.0 * GRAVITY_M_S2);
  const hm = k * velocityHead;
  const f = friction(re, 0);
  const hf = f * length / d * velocityHead;
  return { v, re, f, hf, hm };
}

function compute(args) {
  const q = args.flow_m3_h / 3600.0;
  const d = args.inner_diameter_m;
  const length = args.length_m;
  const eps = args.roughness_m;
  const rho = args.density_kg_m3;
  const nu = args.kinematic_viscosity_m2_s;
  const k = args.minor_loss_k === undefined ? 0 : args.minor_loss_k;
  const dz = args.elevation_change_m === undefined ? 0 : args.elevation_change_m;
  const rr = eps / d;
  const flow = headLoss(q, d, length, k, nu, re => colebrookWhite(re, rr));
  const check = flow.re < LAMINAR_LIMIT_RE ? null : swameeJain(flow.re, rr);
  const regime = flow.re < LAMINAR_LIMIT_RE ? 'laminar' : (flow.re < TURBULENT_LIMIT_RE ? 'transitional' : 'turbulent');
  const warnings = [];
  if (regime === 'transitional') warnings.push('transitional flow (2300 <= Re < 4000): turbulent correlation used');
  const limit = args.velocity_limit_m_s;
  let status = 'not established';
  let utilisation = null;
  if (limit === undefined) {
    warnings.push('velocity check not established: velocity limit by service not supplied; no public table held');
  } else {
    status = atMost(flow.v, limit) ? 'within' : 'exceeds';
    utilisation = flow.v / limit;
  }
  const head = flow.hf + flow.hm;
  const total = head + dz;
  const result = {
    velocity_m_s: flow.v,
    reynolds: flow.re,
    regime,
    friction_factor: flow.f,
    swamee_jain_friction_factor: check,
    swamee_jain_spread_percent: check === null ? null : 100 * (check / flow.f - 1),
    friction_head_m: flow.hf,
    minor_head_m: flow.hm,
    head_loss_m: head,
    elevation_change_m: dz,
    total_head_m: total,
    pressure_drop_kpa: rho * GRAVITY_M_S2 * head / 1000.0,
    total_pressure_drop_kpa: rho * GRAVITY_M_S2 * total / 1000.0,
    velocity_check_status: status,
    velocity_limit_m_s: limit === undefined ? null : limit,
    velocity_utilisation: utilisation,
  };
  if (!Object.values(result).every(v => typeof v !== 'number' || Number.isFinite(v))) {
    throw new RefusedInput('The head loss falls outside the numeric range of this screen');
  }
  return {
    result,
    method: 'h = (f L / D + sum K) V² / (2 g) with V = Q / (pi D² / 4) and g = 9.80665 m/s². '
      + 'Below Re = 2300, f = 64/Re (Hagen-Poiseuille) with no independent check. '
      + 'At Re >= 2300, Swamee-Jain (1976) provides the starting value and check for the Colebrook-White iteration. '
      + 'Pressure drop is rho g h. The total adds the elevation change.',
    references: REFERENCES,
    assumptions: [
      'Steady, incompressible, single-phase flow in one round pipe of constant bore at constant temperature.',
      'The fitting loss sum K is the caller\'s, from a cited public table; no K-factor table is held.',
      'The velocity limit by service is the caller\'s; without one the velocity check is not established.',
    ],
    validity_range: [
      'Between Re = 2300 and 4000 the flow is transitional and the turbulent correlation is used anyway.',
      'No pump curve, cavitation, water hammer, two-phase or non-Newtonian flow.',
      'Tool limits are 0 to 100000 m3/h, 0.005 to 5 m bore, roughness under 0.1 of the bore and 1e-8 to 0.01 m2/s viscosity.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'line_pressure_drop',
  title: 'Line pressure drop',
  description: 'Darcy-Weisbach line head loss, Colebrook-White f, Swamee-Jain check. K and velocity limit are inputs.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  verdicts: [{ field: 'velocity_check_status', pass: 'within', fail: 'exceeds' }],
  portedFrom: ['digitalmodel.process_piping.floater_screen.line_pressure_drop'],
  source: 'mcp-server/tools/line-pressure-drop.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The tool example worked again in this batch: V = 0.1 / (pi 0.2^2 / 4) = 3.183 m/s, Re = 606,305, Colebrook-White '
        + 'f = 0.015422 by fixed-point iteration, h = (f 150 / 0.2 + 4.5) V^2 / (2 g) = 8.300 m, the tool values; Swamee and Jain (1976) '
        + 'agrees within 0.6 %. Parity with digitalmodel process_piping.floater_screen.line_pressure_drop: 8 cases. '
        + 'No published worked example is pinned.',
    },
    known_limits: [
      'Between Re = 2300 and 4000 the flow is transitional and the turbulent correlation is used anyway; the head loss there is uncertain in either direction.',
      'The fitting K sum and the velocity limit are the user\'s; no K-factor table or service velocity table is held.',
      'Steady, incompressible, single-phase flow in one round pipe of constant bore: no pump curve, cavitation, water hammer, two-phase or non-Newtonian flow.',
    ],
  },
  example: {
    flow_m3_h: 360, inner_diameter_m: 0.2, length_m: 150, roughness_m: 0.000045,
    density_kg_m3: 1025, kinematic_viscosity_m2_s: 1.05e-6, minor_loss_k: 4.5, elevation_change_m: 12,
    velocity_limit_m_s: 3.5,
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: {
      text: 'line pressure drop',
      intro: 'find the head loss of a pipe line',
    },
    page: {
      summary:
        'Head loss, pressure drop, velocity and Reynolds number of one line at a steady flow, by Darcy-Weisbach '
        + 'with the Colebrook-White friction factor and a Swamee-Jain check. Fitting K and the velocity limit are inputs.',
      basis: 'Darcy-Weisbach, Colebrook-White and Swamee and Jain (1976) as implemented by digitalmodel',
      example:
        'Seawater of density 1025 kg per cubic metre and kinematic viscosity 0.00000105 square metres per second flows at '
        + '360 cubic metres per hour through a line of 0.2 m bore, 150 m long, roughness 0.000045 m, fittings K = 4.5, '
        + 'rising 12 m. What are the head loss and pressure drop, and is the velocity within 3.5 m/s?',
    },
  },
};
