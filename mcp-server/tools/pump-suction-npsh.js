'use strict';

// Pump suction head available (NPSHa), margin on the maker's NPSHr and, when the discharge is given, total dynamic head.
// Port of digitalmodel.process_piping.npsh (aceengineer-website #838): check_suction (through npsh_available) and
// total_dynamic_head, with the same order of arithmetic:
//   rho g                 rho_g = rho x 9.80665                                       [N/m3]
//   NPSHa                 (p_s - p_v) / rho_g + (z_s - h_s)                           [m], p_s and p_v absolute
//   margin                NPSHa - NPSHr [m]; ratio NPSHa / NPSHr (reporting only)
//   status                PASS when NPSHa >= required_ratio x NPSHr through limits.atLeast: a value within 1e-9
//                         (relative) of the limit counts as at it, as in every Deckhand verdict. The engine compares
//                         Fractions exactly, so the two can differ only within that band.
//   TDH                   (p_d - p_s) / rho_g + (z_d - z_s) + v_d^2 / (2 g) + h_s + h_d   [m], v_d = 0 (engine default)
// The suction surface is the TDH source: same pressure, same height above the pump datum, same suction loss, and a
// velocity of zero at the surface. Pressures enter in kPa and are multiplied by 1000 before the engine arithmetic
// (the parity adapter does the same). p_s - p_v and z_s - h_s are single IEEE subtractions, which round the exact
// difference once, as float(Fraction(a) - Fraction(b)) does in the engine.
// No margin is built in: the required ratio and its basis are the caller's.
const { RefusedInput } = require('./common');
const { atLeast } = require('../limits');

const GRAVITY_M_S2 = 9.80665;

const kpa = { type: 'number', exclusiveMinimum: 0, maximum: 100000, description: '[kPa]' };
const head = { type: 'number', minimum: 0, maximum: 1000, description: '[m]' };
const level = { type: 'number', minimum: -1000, maximum: 1000, description: '[m]' };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['surface_pressure_kpa_abs', 'vapour_pressure_kpa_abs', 'density_kg_m3', 'surface_height_m',
    'suction_loss_m', 'npshr_m', 'required_ratio', 'ratio_basis'],
  properties: {
    surface_pressure_kpa_abs: kpa,
    vapour_pressure_kpa_abs: kpa,
    density_kg_m3: { type: 'number', minimum: 1, maximum: 3000, description: '[kg/m3]' },
    surface_height_m: level,
    suction_loss_m: head,
    npshr_m: { type: 'number', exclusiveMinimum: 0, maximum: 1000, description: '[m]' },
    required_ratio: { type: 'number', minimum: 1, maximum: 10, description: '[-]' },
    ratio_basis: { type: 'string', maxLength: 160 },
    discharge_pressure_kpa_abs: kpa,
    discharge_height_m: level,
    discharge_loss_m: head,
  },
};

const DISCHARGE = ['discharge_pressure_kpa_abs', 'discharge_height_m', 'discharge_loss_m'];

function crossCheck(a) {
  if (!String(a.ratio_basis).trim()) return 'ratio_basis: state the source of the required ratio (no default)';
  if (a.vapour_pressure_kpa_abs > a.surface_pressure_kpa_abs) {
    return 'vapour_pressure_kpa_abs: exceeds surface_pressure_kpa_abs, so the liquid boils at the surface';
  }
  const given = DISCHARGE.filter(k => a[k] !== undefined);
  if (given.length && given.length < DISCHARGE.length) {
    const missing = DISCHARGE.filter(k => a[k] === undefined);
    return `${missing[0]}: the total head needs ${DISCHARGE.join(', ')} together (no default)`;
  }
  return null;
}

function finite(fields) {
  for (const [name, value] of Object.entries(fields)) {
    if (!Number.isFinite(value)) throw new RefusedInput(`${name}: overflowed a float; check the inputs`);
  }
}

function compute(a) {
  const ps = a.surface_pressure_kpa_abs * 1000;
  const pv = a.vapour_pressure_kpa_abs * 1000;
  const rho = a.density_kg_m3;
  const zs = a.surface_height_m;
  const hs = a.suction_loss_m;
  const npshr = a.npshr_m;
  const ratioRequired = a.required_ratio;
  const rhoG = rho * GRAVITY_M_S2;
  const npsha = (ps - pv) / rhoG + (zs - hs);
  const ratio = npsha / npshr;
  const margin = npsha - npshr;
  finite({ npsha_m: npsha, margin_ratio: ratio, margin_m: margin });
  const pass = atLeast(npsha, ratioRequired * npshr);
  const result = {
    pressure_head_m: ps / rhoG,
    vapour_head_m: pv / rhoG,
    static_head_m: zs,
    loss_head_m: hs,
    npsha_m: npsha,
    npshr_m: npshr,
    margin_m: margin,
    margin_ratio: ratio,
    required_ratio: ratioRequired,
    required_npsha_m: ratioRequired * npshr,
    pass_fail: pass ? 'PASS' : 'FAIL',
  };
  const warnings = ['NPSHr is taken at the duty flow from the pump maker; it is not checked here.'];
  if (npsha <= 0) warnings.push('NPSHa is not positive: the pump cannot be fed at this duty.');

  if (a.discharge_pressure_kpa_abs !== undefined) {
    const pd = a.discharge_pressure_kpa_abs * 1000;
    const zd = a.discharge_height_m;
    const vd = 0.0;
    const pressure = (pd - ps) / rhoG;
    const stat = zd - zs;
    const velocity = (vd * vd - 0.0 * 0.0) / (2.0 * GRAVITY_M_S2);
    const loss = hs + a.discharge_loss_m;
    const tdh = pressure + stat + velocity + loss;
    finite({ tdh_m: tdh });
    Object.assign(result, {
      tdh_pressure_head_m: pressure,
      tdh_static_head_m: stat,
      tdh_velocity_head_m: velocity,
      tdh_loss_head_m: loss,
      tdh_m: tdh,
    });
    if (tdh <= 0) warnings.push('TDH is not positive: the flow runs by gravity and pressure alone.');
  }

  return {
    result,
    method: 'Steady energy balance from the suction liquid surface to the impeller eye: NPSHa = (p_s - p_v) / (rho g) '
      + '+ z_s - h_s, with absolute pressures and the surface velocity head taken as zero. The suction check is met when NPSHa >= '
      + `required_ratio x NPSHr (basis: ${String(a.ratio_basis).trim()}). With the discharge given, TDH = `
      + '(p_d - p_s) / (rho g) + (z_d - z_s) + h_s + h_d from the suction surface to the discharge point; both velocity '
      + 'heads are taken as zero.',
    references: ['digitalmodel process_piping.npsh check_suction and total_dynamic_head (aceengineer-website #838): '
      + 'steady energy balance, no margin built in'],
    assumptions: [
      'Pressures are absolute and heights are measured from the pump datum (impeller eye centreline); a negative '
        + 'surface height is a suction lift.',
      'Losses are friction plus minor losses at the duty flow, for example from a Darcy-Weisbach calculation.',
      'The required ratio and its basis are the caller\'s; no default margin is applied.',
    ],
    validity_range: [
      'The discharge velocity head is taken as zero (the engine default, a large vessel); a free jet or a fast '
        + 'outlet line needs v^2 / (2 g) added to the TDH.',
      'Not covered: dissolved-gas release, transient suction pressure, NPSHr correction for liquids other than cold '
        + 'water, inducers and suction-specific-speed checks.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'density_kg_m3', unit: 'kg/m3', low: 400, high: 2000,
    basis: 'liquids pumped in process and utility service lie between about 500 kg/m3 (light hydrocarbons) and '
      + '1200 kg/m3 (brines); fresh water is about 1000 kg/m3',
    hint: 'A density in t/m3 or g/cm3 must be multiplied by 1000.',
  },
  {
    field: 'surface_pressure_kpa_abs', unit: 'kPa absolute', low: 5, high: 5000,
    basis: 'an open sump at sea level is at about 101 kPa absolute; a gauge reading must have the atmosphere added',
    hint: 'A pressure in bar must be multiplied by 100; a gauge pressure needs the atmospheric pressure added.',
  },
];

// Invented example: cold liquid in an open sump 2 m above the pump datum, 0.8 m suction loss, NPSHr 4 m, ratio 1.3,
// delivered to a vented tank 30 m above the datum with 5 m discharge loss.
const EXAMPLE = {
  surface_pressure_kpa_abs: 101.325,
  vapour_pressure_kpa_abs: 2.3,
  density_kg_m3: 998,
  surface_height_m: 2,
  suction_loss_m: 0.8,
  npshr_m: 4,
  required_ratio: 1.3,
  ratio_basis: 'invented example margin',
  discharge_pressure_kpa_abs: 101.325,
  discharge_height_m: 30,
  discharge_loss_m: 5,
};

module.exports = {
  name: 'pump_suction_npsh',
  title: 'Pump NPSH available and head',
  description: 'Pump NPSHa from absolute pressures and heights above the pump datum, margin on NPSHr at the user\'s ratio, total head (m).',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'pass_fail', pass: 'PASS' }],
  portedFrom: [
    'digitalmodel.process_piping.npsh.check_suction',
    'digitalmodel.process_piping.npsh.npsh_available',
    'digitalmodel.process_piping.npsh.total_dynamic_head',
  ],
  source: 'mcp-server/tools/pump-suction-npsh.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand check of the tool example: NPSHa = (101,325 - 2,300) / (998 x 9.80665) + 2 - 0.8 = 11.318 m, '
        + 'margin 7.318 m on NPSHr 4 m, PASS against 1.3 x 4 = 5.2 m; TDH = 0 + (30 - 2) + 0 + 0.8 + 5 = 33.8 m. '
        + 'The golden values come from digitalmodel process_piping.npsh, so they are not an independent check. '
        + 'No published worked example is pinned.',
    },
    known_limits: [
      'The surface velocity head is taken as zero: a suction from a moving stream or small vessel has a little more NPSHa than this result.',
      'NPSHr is the maker\'s value for cold water; NPSHr for hot water or hydrocarbons is not corrected.',
      'Dissolved-gas release and transient suction pressure are not covered; each can make the real NPSHa lower than this result.',
      'Inducer and suction-specific-speed checks are not made.',
    ],
  },
  catalog: {
    label: { text: 'pump suction NPSH', intro: 'check the suction head available to a pump' },
    page: {
      summary: 'Net positive suction head available (NPSHa) from the absolute surface and vapour pressures, the '
        + 'liquid level above the pump datum and the suction loss; the margin on the maker&rsquo;s NPSHr at the '
        + 'ratio the user gives with its basis; and, with the discharge given, the total dynamic head. No margin '
        + 'is built in.',
      basis: 'steady energy balance, as implemented by digitalmodel',
      example: 'Cold water in an open sump 2 m above the pump datum, vapour pressure 2.3 kPa, suction loss 0.8 m, '
        + 'NPSHr 4 m. Is the suction head enough at a ratio of 1.3, and what total head lifts it to a vented tank '
        + '30 m above the datum with 5 m of discharge loss?',
    },
  },
};
