'use strict';

// Time and distance to the watch circle after a DP drilling vessel loses position (screening).
// Port of digitalmodel.drilling_riser.drift_off.drift_off_kinematics (digitalmodel #9655, aceengineer-website #843),
// with the same order of arithmetic (SI units):
//   net drift force      f_net = f_env - eta T
//   acceleration         a = f_net / m_eff
//   time to limit        r_watch - x0 = v0 t + a t^2 / 2  ->  t = (-v0 + sqrt(v0^2 + 2 a (r_watch - x0))) / a
//   lead-time margin     t - t_eds - t_now
//   disconnect offset    x0 + v0 t_d + a t_d^2 / 2 at t_d = t - t_eds
// Status station_held when f_net <= 0; escalate when x0 >= r_watch or the margin or the EDS window is at or below
// 0 s; otherwise drift_off. The watch-circle radius (riser envelope scan) and the environmental force (mooring
// force model) of the full drift_off_screen are about 1,270 lines of engine; the caller supplies both here.
// The engine returns infinite times when the station is held; JSON carries no infinity, so the tool returns null.

const { validate } = require('../validate');
const { RefusedInput } = require('./common');

const SCOPE = 'a lower bound on the time to limit: hull drag, riser restoring force and thruster ramp-down are left '
  + 'out; the watch-circle radius and the environmental force are inputs, not computed';

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['r_watch_m', 'f_env_n', 'm_eff_kg', 't_eds_s'],
  properties: {
    r_watch_m: { type: 'number', minimum: 0, maximum: 10000, description: '[m]' },
    f_env_n: { type: 'number', exclusiveMinimum: 0, maximum: 1e9, description: '[N]' },
    m_eff_kg: { type: 'number', exclusiveMinimum: 0, maximum: 1e10, description: '[kg]' },
    t_eds_s: { type: 'number', exclusiveMinimum: 0, maximum: 3600, description: '[s]' },
    surviving_thrust_n: { type: 'number', minimum: 0, maximum: 1e9, default: 0, description: '[N]' },
    thrust_efficiency_frac: { type: 'number', minimum: 0, maximum: 1, default: 0, description: '[-]' },
    x0_m: { type: 'number', minimum: -10000, maximum: 10000, default: 0, description: '[m]' },
    v0_mps: { type: 'number', minimum: -100, maximum: 100, default: 0, description: '[m/s]' },
    t_now_s: { type: 'number', minimum: 0, maximum: 86400, default: 0, description: '[s]' },
  },
};

// The engine declares station_held whenever f_net <= 0, whatever the offset and speed at loss of position. That
// shortcut does not hold for a vessel already at or beyond the watch circle, or one already drifting outward: refuse
// those inputs rather than report a held station (review of #954).
function crossCheck(a) {
  const thrust = a.surviving_thrust_n === undefined ? 0.0 : a.surviving_thrust_n;
  const eta = a.thrust_efficiency_frac === undefined ? 0.0 : a.thrust_efficiency_frac;
  if (!(a.f_env_n - eta * thrust <= 0.0)) return null;
  const x0 = a.x0_m === undefined ? 0.0 : a.x0_m;
  const v0 = a.v0_mps === undefined ? 0.0 : a.v0_mps;
  if (x0 >= a.r_watch_m) {
    return 'x0_m: the vessel is at or beyond the watch circle while the credited thrust holds station; the '
      + 'station-held shortcut does not cover this state (treat it as an escalation)';
  }
  if (v0 > 0.0) {
    return 'v0_mps: the vessel is already drifting outward while the credited thrust holds station; the constant-'
      + 'acceleration screen does not model the coasting drift, so it cannot state the time to limit';
  }
  return null;
}

// Direct calls take bounded, finite JSON numbers only; text is refused. tools/call first reads a text that is
// exactly a plain number as that number (coerce.js). No default stands in for a required input.
function compute(a) {
  const invalid = validate(inputSchema, a) || crossCheck(a);
  if (invalid) throw new RefusedInput(invalid);

  const rWatch = a.r_watch_m;
  const fEnv = a.f_env_n;
  const mEff = a.m_eff_kg;
  const tEds = a.t_eds_s;
  const thrust = a.surviving_thrust_n === undefined ? 0.0 : a.surviving_thrust_n;
  const eta = a.thrust_efficiency_frac === undefined ? 0.0 : a.thrust_efficiency_frac;
  const x0 = a.x0_m === undefined ? 0.0 : a.x0_m;
  const v0 = a.v0_mps === undefined ? 0.0 : a.v0_mps;
  const tNow = a.t_now_s === undefined ? 0.0 : a.t_now_s;
  const fNet = fEnv - eta * thrust;

  const warnings = [SCOPE];
  const out = (status, time, disconnect, margin) => ({
    f_net_n: fNet,
    time_to_limit_s: time,
    point_of_disconnect_m: disconnect,
    lead_time_margin_s: margin,
    status,
  });

  let result;
  if (fNet <= 0.0) {
    // The engine returns math.inf for both times; null here.
    result = out('station_held', null, rWatch, null);
    warnings.push('station held: the credited thrust balances the environmental force, so the vessel does not drift '
      + 'off; time to limit and lead-time margin are null (infinite in the engine)');
  } else {
    const remaining = rWatch - x0;
    if (remaining <= 0.0) {
      result = out('escalate', 0.0, x0, -tEds - tNow);
    } else {
      const acc = fNet / mEff;
      const tLimit = (-v0 + Math.sqrt(v0 ** 2 + 2.0 * acc * remaining)) / acc;
      const tDisc = tLimit - tEds;
      const margin = tLimit - tEds - tNow;
      if (tDisc <= 0.0 || margin <= 0.0) {
        result = out('escalate', tLimit, x0, margin);
      } else {
        result = out('drift_off', tLimit, x0 + v0 * tDisc + 0.5 * acc * tDisc ** 2, margin);
      }
    }
    if (result.status === 'escalate') {
      warnings.push('escalate: the vessel is at or beyond the watch circle, or an EDS started now does not finish '
        + 'before it reaches the limit; disconnect now');
    }
  }
  if (!Object.values(result).every(v => v === null || typeof v === 'string' || Number.isFinite(v))) {
    throw new RefusedInput('the result is not finite; check the scale of the inputs');
  }

  return {
    result,
    method: 'Constant-acceleration drift from the offset at loss of position to the watch circle (digitalmodel '
      + 'drilling_riser.drift_off.drift_off_kinematics): f_net = f_env - eta T, a = f_net / m_eff, '
      + 'r_watch - x0 = v0 t + a t^2 / 2, lead-time margin = t - t_eds - t_now, and the offset at t - t_eds where the '
      + 'EDS must start.',
    references: [
      'digitalmodel drilling_riser.drift_off.drift_off_kinematics (digitalmodel #9655, aceengineer-website #843)',
    ],
    assumptions: [
      'The watch-circle radius is the offset limit of the riser (from the user\'s own riser envelope analysis).',
      'The environmental force is the steady wind, wave-drift and current force on the vessel in the drift direction.',
      'The effective mass includes added mass in the drift direction; a lower mass gives a shorter time.',
    ],
    validity_range: [
      'Constant force and mass along the drift: hull drag, riser restoring force and thruster ramp-down are not '
        + 'modelled, so the time to limit is a lower bound.',
      'One drift direction; the offset, the speed and the limit are measured along it.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'm_eff_kg', unit: 'kg', low: 1e6, high: 5e9,
    basis: 'drilling vessels displace from a few thousand to over a hundred thousand tonnes; added mass adds to that',
    hint: 'A mass in tonnes must be multiplied by 1000.',
  },
  {
    field: 'f_env_n', unit: 'N', low: 1e3, high: 5e7,
    basis: 'mean environmental force on a drilling vessel runs from a few kN in calm weather to tens of MN in a storm',
    hint: 'A force in kN must be multiplied by 1000; in tonnes-force, by 9806.65.',
  },
];

// Constructed benchmark W2006 of digitalmodel #9655 (its drift-off constructed benchmark fixture).
const EXAMPLE = { r_watch_m: 113.2, f_env_n: 36520, m_eff_kg: 1.0e7, t_eds_s: 45 };

module.exports = {
  name: 'dp_drift_off_screen',
  title: 'DP drift-off time to the watch circle',
  description: 'Time to the watch circle and EDS margin after a DP drilling vessel loses position.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.drilling_riser.drift_off.drift_off_kinematics'],
  source: 'mcp-server/tools/dp-drift-off-screen.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand check of the constructed W2006 case (digitalmodel #9655): a = 36,520 / 1.0e7 = 0.003652 m/s2; '
        + 't = sqrt(2 x 113.2 / 0.003652) = 248.98 s; margin 248.98 - 45 = 203.98 s; disconnect offset '
        + '0.5 x 0.003652 x 203.98^2 = 75.98 m. The golden cases were generated from digitalmodel, so they are not an '
        + 'independent check. No published worked example is pinned.',
    },
    known_limits: [
      'Lower bound on time: hull drag, riser restoring force and thruster ramp-down are left out.',
      'The watch-circle radius and the environmental force are inputs; the riser envelope and force model are not in this tool.',
      'Constant force and mass along one drift direction.',
    ],
  },
  catalog: {
    label: { text: 'DP drift-off', intro: 'find the time to the watch circle and the EDS margin after a DP vessel loses position' },
    page: {
      summary: 'Time for a drilling vessel to drift from its offset at loss of position to the watch circle, the '
        + 'lead-time margin over the emergency disconnect sequence and the offset at which the EDS must start. '
        + 'Constant-acceleration screen.',
      basis: 'constant-acceleration kinematics, as implemented by digitalmodel drilling_riser.drift_off',
      example: 'A drilling vessel of 10000000 kg effective mass loses position under a 36520 N environmental force. '
        + 'The watch circle is 113.2 m and the EDS takes 45 s. How long until it reaches the limit, and what margin is left?',
    },
  },
};
