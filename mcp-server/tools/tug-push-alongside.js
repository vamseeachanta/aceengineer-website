'use strict';

// Push needed at a forward and an aft tug to hold a ship alongside in beam wind and current.
// Port of digitalmodel.tug.push_alongside.tug_push_alongside (first slice of digitalmodel#7718), with the same
// order of arithmetic. The force and yaw coefficients and the push fraction are caller inputs: their published
// values (ROM 3.1, tug push-mode papers) are not established in digitalmodel, so the tool names them as gaps.
const { EDITION_NOT_ESTABLISHED, listSchema } = require('./common');

// push_alongside.G and TF_N: 1 tf = 9.80665 kN (exact); RHO_AIR_ISA, ISO 2533:1975 sea level.
const TF_N = 1000 * 9.80665;
const RHO_AIR_ISA = 1.225;
const RHO_WATER = 1025;

// Shared field objects: tools/list shows each once (listSchema).
const coef = { type: 'number', minimum: -5, maximum: 5, description: '[-]' };
const area = { type: 'number', minimum: 0, maximum: 100000, description: '[m^2]' };
const count = { type: 'integer', minimum: 1, maximum: 20, description: '[-]' };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'ship_length_m', 'wind_speed_m_s', 'wind_area_m2', 'wind_cy', 'wind_cn', 'current_speed_m_s', 'current_area_m2',
    'current_cy', 'current_cn', 'tug_fwd_m', 'tug_aft_m', 'bollard_pull_tf', 'push_fraction',
  ],
  properties: {
    ship_length_m: { type: 'number', exclusiveMinimum: 0, maximum: 500, description: '[m]' },
    wind_speed_m_s: { type: 'number', minimum: 0, maximum: 80, description: 'Beam [m/s]' },
    wind_area_m2: area,
    wind_cy: coef,
    wind_cn: coef,
    current_speed_m_s: { type: 'number', minimum: 0, maximum: 5, description: 'Beam [m/s]' },
    current_area_m2: area,
    current_cy: coef,
    current_cn: coef,
    tug_fwd_m: { type: 'number', minimum: -300, maximum: 300, description: 'Fwd of midships [m]' },
    tug_aft_m: { type: 'number', minimum: -300, maximum: 300, description: 'Aft of midships [m]' },
    bollard_pull_tf: { type: 'number', exclusiveMinimum: 0, maximum: 300, description: 'Each tug [tf]' },
    push_fraction: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Of bollard pull [-]' },
    tugs_fwd: count,
    tugs_aft: count,
    rho_air_kg_m3: { type: 'number', exclusiveMinimum: 0, maximum: 5, description: 'Default 1.225 [kg/m^3]' },
    rho_water_kg_m3: { type: 'number', minimum: 900, maximum: 1100, description: 'Default 1025 [kg/m^3]' },
  },
};

function crossCheck(args) {
  // Positions from midships: forward positive for tug_fwd_m, aft positive for tug_aft_m.
  return args.tug_fwd_m <= -args.tug_aft_m
    ? 'tug_fwd_m and tug_aft_m: the forward tug must lie forward of the aft tug (tug_fwd_m + tug_aft_m above 0)'
    : null;
}

function compute(args) {
  const length = args.ship_length_m;
  const vw = args.wind_speed_m_s;
  const vc = args.current_speed_m_s;
  const xF = args.tug_fwd_m;
  // The engine's x_aft is forward positive.
  const xA = -args.tug_aft_m;
  const rhoA = args.rho_air_kg_m3 ?? RHO_AIR_ISA;
  const rhoW = args.rho_water_kg_m3 ?? RHO_WATER;
  const counts = { forward: args.tugs_fwd, aft: args.tugs_aft };

  const span = xF - xA;
  // Wind per V^2 and the current part, so the limiting wind speed is exact (push_alongside).
  const qw = 0.5 * rhoA * args.wind_area_m2;
  const fwUnit = qw * args.wind_cy;
  const mwUnit = qw * length * args.wind_cn;
  const fc = 0.5 * rhoW * vc ** 2 * args.current_area_m2 * args.current_cy;
  const mc = 0.5 * rhoW * vc ** 2 * args.current_area_m2 * length * args.current_cn;
  const fw = fwUnit * vw ** 2;
  const mw = mwUnit * vw ** 2;
  const force = fw + fc;
  const moment = mw + mc;

  const share = (f, m) => {
    const fFwd = (m - f * xA) / span;
    return [fFwd, f - fFwd];
  };
  const [fFwd, fAft] = share(force, moment);
  const [aFwd, aAft] = share(fwUnit, mwUnit);
  const [bFwd, bAft] = share(fc, mc);
  const capacityTf = args.push_fraction * args.bollard_pull_tf;

  const warnings = [];
  const result = {};
  for (const [name, req] of [['forward', fFwd], ['aft', fAft]]) {
    const reqTf = req / TF_N;
    const n = counts[name];
    let needed = null;
    let util = null;
    let status;
    if (req < 0) {
      status = 'not established';
      warnings.push(`${name} position needs a pull of ${(-reqTf).toFixed(3)} tf, not a push: `
        + 'pulling tugs are outside this screen');
    } else {
      needed = reqTf > 0 ? Math.ceil(reqTf / capacityTf - 1e-12) : 0;
      if (n !== undefined) {
        util = reqTf / (n * capacityTf);
        status = util <= 1 ? 'pass' : 'fail';
      } else {
        util = needed ? reqTf / (needed * capacityTf) : 0;
        status = 'sized';
      }
    }
    Object.assign(result, {
      [`push_required_${name}_tf`]: reqTf,
      [`tugs_needed_${name}`]: needed,
      [`utilisation_${name}`]: util,
      [`status_${name}`]: status,
    });
  }

  let limiting = null;
  if (counts.forward !== undefined && counts.aft !== undefined) {
    const limits = [];
    for (const [a, b, n] of [[aFwd, bFwd, counts.forward], [aAft, bAft, counts.aft]]) {
      const cap = n * capacityTf * TF_N;
      if (b > cap) limits.push(0);
      else if (a > 0) limits.push(Math.sqrt((cap - b) / a));
    }
    if (limits.length) limiting = Math.min(...limits);
    else warnings.push('the wind does not load either position toward the tugs: no limiting wind speed');
  }

  const neededTotal = result.tugs_needed_forward === null || result.tugs_needed_aft === null
    ? null : result.tugs_needed_forward + result.tugs_needed_aft;

  return {
    result: {
      lateral_force_kn: force / 1000,
      yaw_moment_kn_m: moment / 1000,
      wind_force_kn: fw / 1000,
      current_force_kn: fc / 1000,
      push_capacity_per_tug_tf: capacityTf,
      ...result,
      tugs_needed_total: neededTotal,
      limiting_wind_speed_m_s: limiting,
    },
    method: 'F = 1/2 rho V^2 A_L C_y and M = 1/2 rho V^2 A_L L C_n for wind and current, the moment about midships, '
      + 'bow away from the tugs positive. Two-support statics: F_fwd = (M - F x_aft) / (x_fwd - x_aft), '
      + 'F_aft = F - F_fwd. Push capacity per tug = push fraction x bollard pull; tugs needed = ceil(push / capacity). '
      + 'The limiting wind speed is where the governing position uses the whole capacity of the given fleet.',
    references: [
      'digitalmodel tug.push_alongside.tug_push_alongside (first slice of digitalmodel issue 7718): drag-form loads '
        + 'and two-support statics',
      'ISO 2533:1975 International Standard Atmosphere, sea-level air density 1.225 kg/m^3 (the default)',
    ],
    assumptions: [
      'Steady beam wind and current act in the same lateral direction, away from the pushing tugs.',
      'Two pushing positions; the yaw moment is about midships, bow away from the tugs positive.',
      `Air density ${rhoA} kg/m^3, water density ${rhoW} kg/m^3; 1 tf = 9.80665 kN.`,
    ],
    validity_range: [
      'A static screen of push needed. Mooring line and fender reactions, tug motions in waves and dynamic loads '
        + 'are not included. A negative share means a pull, which is outside the screen.',
      'Wind and current force and yaw coefficients are inputs: their values from ROM 3.1 or published coefficient '
        + 'papers, and the spread between sources, are not established.',
      'The push fraction of bollard pull, and its reduction in waves and with speed, is an input: published values '
        + 'for ASD and conventional tugs are not established.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'wind_speed_m_s', unit: 'm/s', low: 1, high: 40,
    basis: 'berthing and alongside operations stop well below storm wind speeds of about 25 to 30 m/s',
    hint: 'A speed in knots must be multiplied by 0.5144; in km/h, divided by 3.6.',
  },
  {
    field: 'bollard_pull_tf', unit: 'tf', low: 5, high: 150,
    basis: 'harbour and terminal tugs have bollard pulls of about 20 to 100 tf',
    hint: 'A bollard pull in kN must be divided by 9.80665.',
  },
];

// Generic ship after the digitalmodel test: L 200 m, 20 m/s wind on 3000 m^2, 0.5 m/s current on 2000 m^2.
const EXAMPLE = {
  ship_length_m: 200,
  wind_speed_m_s: 20,
  wind_area_m2: 3000,
  wind_cy: 0.9,
  wind_cn: 0.05,
  current_speed_m_s: 0.5,
  current_area_m2: 2000,
  current_cy: 0.6,
  current_cn: 0,
  tug_fwd_m: 60,
  tug_aft_m: 60,
  bollard_pull_tf: 50,
  push_fraction: 0.8,
};

module.exports = {
  name: 'tug_push_alongside',
  title: 'Tug push to hold a ship alongside in beam wind and current',
  description: 'Beam wind and current: push (tf) at fwd and aft tugs, tugs needed, limiting wind. Cy, Cn are inputs.',
  inputSchema,
  listSchema: listSchema(inputSchema, { coef, area, count }),
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.tug.push_alongside.tug_push_alongside'],
  source: 'mcp-server/tools/tug-push-alongside.js',
  links: {},
  // No standard clause is applied; the coefficient sources are not established.
  editionBasis: EDITION_NOT_ESTABLISHED,
  example: EXAMPLE,
  catalog: {
    label: { text: 'tug push alongside', intro: 'size the tug push to hold a ship alongside' },
    page: {
      summary: 'Beam wind and current force and yaw moment on a ship in drag form from the coefficients the user '
        + 'gives, the push needed at a forward and an aft tug position, the number of tugs of a given bollard pull and '
        + 'push fraction, and the limiting wind speed for a given fleet. Pulling tugs are outside the screen.',
      basis: 'drag-form wind and current loads with two-support statics, as implemented by digitalmodel',
      example: 'A 200 m ship with 3000 m^2 windage (Cy 0.9, Cn 0.05) and 2000 m^2 underwater lateral area (Cy 0.6) '
        + 'is held alongside in 20 m/s beam wind and 0.5 m/s current by tugs 60 m forward and 60 m aft of midships. Each '
        + 'tug has 50 tf bollard pull and pushes at 0.8 of it. How much push is needed at each position, and how many '
        + 'tugs?',
    },
  },
};
