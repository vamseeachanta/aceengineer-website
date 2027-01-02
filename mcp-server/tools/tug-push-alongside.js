'use strict';

// Push needed at a forward and an aft tug to hold a ship alongside in beam wind and current.
// Port of digitalmodel.tug.push_alongside.tug_push_alongside (first slice of digitalmodel#7718, as corrected by
// digitalmodel#8633), with the same order of arithmetic. Wind and current act toward the tugs; F and M are the
// resisting force and moment the tugs supply, away from the tugs. The force and yaw coefficients and the push
// fraction are caller inputs: their published values (ROM 3.1, tug push-mode papers) are not established in
// digitalmodel, so the tool names them as gaps.
const { EDITION_NOT_ESTABLISHED, RefusedInput } = require('./common');
const { atMost, exceeds } = require('../limits');

// push_alongside.G and TF_N: 1 tf = 9.80665 kN (exact). push_alongside.DEFAULT_AIR_DENSITY_KG_M3: the tug toolkit
// value 1.222 kg/m^3 (DNV-OS-C301, April 2011; clause Ch. 2 Sec. 1 B101 assumed), shared with the Python
// required_bollard_pull since digitalmodel #7752. The website's bollard_pull_required uses 1.220 kg/m^3.
const TF_N = 1000 * 9.80665;
const RHO_AIR = 1.222;
const RHO_WATER = 1025;

// Shared field objects: tools/list shows each once.
const coef = { type: 'number', description: '[-]' };
// Lateral force coefficients are magnitudes toward the tugs (the engine refuses a negative one).
const cy = { type: 'number', minimum: 0, description: '[-]' };
const area = { type: 'number', minimum: 0, description: '[m^2]' };
const count = { type: 'integer', minimum: 1, description: '[-]' };
// No schema minimum: crossCheck refuses any station aft of the stern or forward of the bow (fwd_m + aft_m above 0
// with each at most length_m / 2 <= 250 m), so a value below -250 m never passes and a minimum would add nothing.
const pos = { type: 'number', maximum: 300, description: '[m]' };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'length_m', 'wind_m_s', 'wind_area_m2', 'wind_cy', 'wind_cn', 'cur_m_s', 'cur_area_m2',
    'cur_cy', 'cur_cn', 'fwd_m', 'aft_m', 'bollard_tf', 'push_frac',
  ],
  properties: {
    length_m: { type: 'number', exclusiveMinimum: 0, maximum: 500, description: '[m]' },
    wind_m_s: { type: 'number', minimum: 0, maximum: 80, description: '[m/s]' },
    wind_area_m2: area,
    wind_cy: cy,
    wind_cn: coef,
    cur_m_s: { type: 'number', minimum: 0, maximum: 5, description: '[m/s]' },
    cur_area_m2: area,
    cur_cy: cy,
    cur_cn: coef,
    fwd_m: pos,
    aft_m: pos,
    bollard_tf: { type: 'number', exclusiveMinimum: 0, description: '[tf]' },
    push_frac: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: '[-]' },
    n_fwd: count,
    n_aft: count,
  },
};

// Accepted domain (validate.js, before compute): every field a finite number, and n_fwd, n_aft whole numbers
// of 1 or more. A text that is exactly a plain number ("50") is read as that number first (coerce.js, #925);
// booleans, null, other text ("about 50", "NaN", dates), lists and objects are refused. length_m in (0, 500], wind_m_s in
// [0, 80], cur_m_s in [0, 5], areas and Cy at least 0, Cn any finite number, positions at most 300 (crossCheck
// bounds them below), bollard_tf above 0, push_frac in (0, 1]. Then, as in the engine: both tugs on the ship and the forward tug
// forward of the aft tug.
function crossCheck(args) {
  // Positions from midships: forward positive for fwd_m, aft positive for aft_m.
  const half = args.length_m / 2;
  if (exceeds(args.fwd_m, half) || exceeds(args.aft_m, half)) {
    return 'fwd_m and aft_m: both tugs must lie on the ship, within half the length (length_m / 2) of midships';
  }
  return args.fwd_m <= -args.aft_m
    ? 'fwd_m and aft_m: the forward tug must lie forward of the aft tug (fwd_m + aft_m above 0)'
    : null;
}

// Above this many tugs at one position the screen refuses: no berthing fleet is near it, and it keeps the count
// loop below bounded (from ceil(ratio) it steps down at most once, as 1e6 x 1e-9 < 1).
const MAX_TUGS = 1e6;

// Fewest tugs whose utilisation passes atMost(util, 1), the rule of the verdict (engine _tugs_needed). Both the
// engine (MAX_TUGS_PER_POSITION, digitalmodel #9024) and the website refuse a count above 1,000,000 or not finite;
// without the bound float64 steps of 1 are lost near 2^53 and the step-down loop would run ratio x 1e-9 times.
function tugsNeeded(name, reqTf, capacityTf) {
  if (reqTf <= 0) return 0;
  const ratio = reqTf / capacityTf;
  if (!Number.isFinite(ratio) || exceeds(ratio, MAX_TUGS)) {
    throw new RefusedInput(`${name} position: the push needed is more than ${MAX_TUGS.toLocaleString('en-US')} `
      + 'tugs of the stated push capacity (or is not finite); outside this screen');
  }
  let needed = Math.ceil(ratio);
  while (needed > 1 && atMost(reqTf / ((needed - 1) * capacityTf), 1)) needed -= 1;
  return needed;
}

// Math.ulp(1) in Python: 2^-52. Python math.isclose(a, b, rel_tol=4 ulp), abs_tol 0.
const CLOSE = 4 * 2 ** -52;
const isClose = (a, b) => a === b || Math.abs(a - b) <= CLOSE * Math.max(Math.abs(a), Math.abs(b));

function compute(args) {
  const length = args.length_m;
  const vw = args.wind_m_s;
  const vc = args.cur_m_s;
  const xF = args.fwd_m;
  // The engine's x_aft is forward positive.
  const xA = -args.aft_m;
  // The engine defaults; the tool takes no density input.
  const rhoA = RHO_AIR;
  const rhoW = RHO_WATER;
  const counts = { forward: args.n_fwd, aft: args.n_aft };

  const span = xF - xA;
  // Wind per V^2 and the current part, so the limiting wind speed is exact (push_alongside).
  const qw = 0.5 * rhoA * args.wind_area_m2;
  const fwUnit = qw * args.wind_cy;
  const mwUnit = qw * length * args.wind_cn;
  const fc = 0.5 * rhoW * vc ** 2 * args.cur_area_m2 * args.cur_cy;
  const mc = 0.5 * rhoW * vc ** 2 * args.cur_area_m2 * length * args.cur_cn;
  const fw = fwUnit * vw ** 2;
  const mw = mwUnit * vw ** 2;
  const force = fw + fc;
  const moment = mw + mc;

  // Each reaction is a difference of two moments; when they agree to roundoff (4 ulp relative to the larger),
  // the resultant passes through the other station and the reaction is zero (engine share).
  const reaction = (left, right) => (isClose(left, right) ? 0 : (left - right) / span);
  const share = (f, m) => [reaction(m, f * xA), reaction(f * xF, m)];
  const [fFwd, fAft] = share(force, moment);
  if (![fw, mw, fc, mc, force, moment, fFwd, fAft].every(Number.isFinite)) {
    throw new RefusedInput('the wind or current load falls outside the numeric range of this screen');
  }
  const [aFwd, aAft] = share(fwUnit, mwUnit);
  const [bFwd, bAft] = share(fc, mc);
  // A push fraction within 1e-9 of 1 (accepted by validate.js) counts as 1, as in the engine.
  const capacityTf = Math.min(args.push_frac, 1) * args.bollard_tf;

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
      needed = tugsNeeded(name, reqTf, capacityTf);
      if (n !== undefined) {
        util = reqTf / (n * capacityTf);
        status = atMost(util, 1) ? 'pass' : 'fail';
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

  // The feasible wind range: 0 <= a V^2 + b <= capacity at both positions, with V^2 >= 0 (engine). Below the
  // minimum or above the limit a position needs a pull or more push than its tugs give.
  let minimum = null;
  let limiting = null;
  if (counts.forward !== undefined && counts.aft !== undefined) {
    let low = 0;
    let high = Infinity;
    for (const [a, b, n] of [[aFwd, bFwd, counts.forward], [aAft, bAft, counts.aft]]) {
      const cap = n * capacityTf * TF_N;
      if (a === 0) {
        if (b < 0 || !atMost(b, cap)) {
          high = -1;
          break;
        }
        continue;
      }
      const [lower, upper] = [-b / a, (cap - b) / a].sort((x, y) => x - y);
      low = Math.max(low, lower);
      high = Math.min(high, upper);
    }
    // low and high can come from different positions and cross by rounding where the range is a single speed.
    // Then the verdict's own rule decides: if either bound, as a wind speed, passes both positions, the range is
    // that one speed; otherwise there is none.
    if (low > high) {
      const passesAt = v2 => {
        const v = Math.sqrt(v2);
        const pushes = share(fwUnit * v ** 2 + fc, mwUnit * v ** 2 + mc);
        return pushes.every((req, i) => req >= 0
          && atMost(req / TF_N / ([counts.forward, counts.aft][i] * capacityTf), 1));
      };
      const point = [low, high].find(v2 => v2 >= 0 && v2 !== Infinity && passesAt(v2));
      if (point !== undefined) {
        low = point;
        high = point;
      }
    }
    if (low <= high) {
      minimum = Math.sqrt(low);
      // JSON holds no infinity: no wind speed limits the fleet.
      if (high !== Infinity) limiting = Math.sqrt(high);
      else warnings.push('the wind does not load either position toward the tugs: no limiting wind speed');
    } else {
      warnings.push('no feasible wind speed for push alone with this fleet');
    }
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
      minimum_wind_speed_m_s: minimum,
      limiting_wind_speed_m_s: limiting,
    },
    method: 'Wind and current act toward the tugs. F = 1/2 rho V^2 A_L C_y and M = 1/2 rho V^2 A_L L C_n are the '
      + 'resisting force and yaw moment the tugs supply, the push acting away from the tugs and positive M turning '
      + 'the bow away from the tugs about midships. Two-support statics with x from midships, forward positive '
      + '(x_fwd = fwd_m, x_aft = -aft_m): F_fwd = (M - F x_aft) / (x_fwd - x_aft), F_aft = (F x_fwd - M) / (x_fwd - '
      + 'x_aft), a reaction within roundoff of zero counted as zero. Push capacity per tug = push fraction x bollard '
      + 'pull; tugs needed = the fewest whose utilisation passes. For a given fleet, the minimum and limiting wind '
      + 'speeds bound the range in which both positions push (0 or more) within their capacity.',
    references: [
      'digitalmodel tug.push_alongside.tug_push_alongside (first slice of digitalmodel issue 7718): drag-form loads '
        + 'and two-support statics',
      'DNV-OS-C301 (April 2011): air density 1.222 kg/m^3, the default, as in digitalmodel required_bollard_pull (clause Ch. 2 Sec. 1 B101 assumed, pending verification)',
    ],
    assumptions: [
      'Steady beam wind and current act toward the tugs, pressing the ship onto their bows.',
      'The required push acts away from the tugs; positive resisting yaw turns the bow away from the tugs about '
        + 'midships.',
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
    field: 'wind_m_s', unit: 'm/s', low: 1, high: 40,
    basis: 'berthing and alongside operations stop well below storm wind speeds of about 25 to 30 m/s',
    hint: 'A speed in knots must be multiplied by 0.5144; in km/h, divided by 3.6.',
  },
  {
    field: 'bollard_tf', unit: 'tf', low: 5, high: 150,
    basis: 'harbour and terminal tugs have bollard pulls of about 20 to 100 tf',
    hint: 'A bollard pull in kN must be divided by 9.80665.',
  },
];

// Generic ship after the digitalmodel test: L 200 m, 20 m/s wind on 3000 m^2, 0.5 m/s current on 2000 m^2.
const EXAMPLE = {
  length_m: 200,
  wind_m_s: 20,
  wind_area_m2: 3000,
  wind_cy: 0.9,
  wind_cn: 0.05,
  cur_m_s: 0.5,
  cur_area_m2: 2000,
  cur_cy: 0.6,
  cur_cn: 0,
  fwd_m: 60,
  aft_m: 60,
  bollard_tf: 50,
  push_frac: 0.8,
};

module.exports = {
  name: 'tug_push_alongside',
  title: 'Tug push to hold a ship alongside in beam wind and current',
  description: 'Tug push (tf) holding a ship in beam wind, current.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.tug.push_alongside.tug_push_alongside'],
  source: 'mcp-server/tools/tug-push-alongside.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The drag-form and two-support statics hand check of the golden review basis (the digitalmodel '
        + 'push-alongside test comparators), worked again in this batch for the tool example: wind 0.5 x 1.222 x 20^2 '
        + 'x 3000 x 0.9 = 659.88 kN, current 0.5 x 1025 x 0.5^2 x 2000 x 0.6 = 153.75 kN, yaw moment 7332 kN m, forward push '
        + '(7332 + 813.63 x 60) / 120 = 467.915 kN = 47.714 tf (2 tugs of 40 tf, utilisation 0.596), aft 35.253 tf (1 tug, 0.881), '
        + 'the tool values. No published worked example is pinned.',
    },
    known_limits: [
      'Wind and current force and yaw coefficients are user inputs; their ROM 3.1 or published values and the spread between sources are not established.',
      'The push fraction of bollard pull is a user input; its reduction in waves and with speed is not modelled, so the push capacity can be too high.',
      'Static screen: mooring line and fender reactions, tug motions in waves and dynamic loads are left out.',
      'A position that needs a pull is outside the screen and is reported as not established.',
    ],
  },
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
