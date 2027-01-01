'use strict';

// Time and distance to the watch circle after a DP drilling vessel loses position (screening).
// Port of digitalmodel.drilling_riser.drift_off.drift_off_kinematics (digitalmodel #9655, aceengineer-website #843),
// with rounding-aware boundary checks (SI units):
//   net drift force      f_net = f_env - eta T
//   acceleration         a = f_net / m_eff
//   time to limit        r_watch - x0 = v0 t + a t^2 / 2  ->  t = (-v0 + sqrt(v0^2 + 2 a (r_watch - x0))) / a
//   lead-time margin     t - t_eds - t_now
//   disconnect offset    x0 + v0 t_d + a t_d^2 / 2 at t_d = t - t_eds
// The engine solves for +r_watch. Reject any earlier contact with -r_watch before using that root.
// Evaluate the EDS offset at loss of position, and the margin and status at the supplied elapsed time.

const { validate } = require('../validate');
const { atLeast, atMost, exceeds, same } = require('../limits');
const { RefusedInput } = require('./common');

const SCOPE = 'The screen omits hull drag, riser restoring force and thruster ramp-down. Time is a lower bound only if '
  + 'motion stays toward the positive limit and actual acceleration never exceeds the model value. '
  + 'Restoring force can assist motion from a negative offset.';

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

// Both crossCheck and compute take only the finite SI numbers declared above. The station-held
// shortcut requires rest strictly inside the circle. Positive drift must reach +r_watch first.
function crossCheck(a) {
  const invalid = validate(inputSchema, a);
  if (invalid) return invalid;
  const { x0_m: x0 = 0, v0_mps: v0 = 0, r_watch_m: radius } = a;
  const credit = (a.thrust_efficiency_frac ?? 0) * (a.surviving_thrust_n ?? 0);
  if (atMost(a.f_env_n, credit)) {
    if (Math.abs(x0) >= radius) {
      return 'x0_m: the vessel is at or beyond the watch circle. Escalate this case. Station held requires a start inside the circle.';
    }
    if (v0 !== 0) {
      return 'v0_mps: station held requires zero initial velocity. Use a model that covers coasting in either direction.';
    }
    return null;
  }
  if (x0 < 0 && x0 <= -radius) {
    return 'x0_m: the vessel starts at or beyond the negative watch-circle limit. Escalate this case.';
  }
  // For v0 < 0 the vessel travels v0²/(2a) toward -radius before reversing. A touch counts.
  const fNet = a.f_env_n - credit;
  if (x0 < radius && v0 < 0 && atLeast(v0 ** 2, 2 * (fNet / a.m_eff_kg) * (radius + x0))) {
    return 'v0_mps: the trajectory can reach the negative watch-circle limit before reversing. '
      + 'Escalate for a two-sided analysis. This screen solves only for the positive limit.';
  }
  return null;
}

// Direct calls take bounded, finite JSON numbers only; text is refused. tools/call first reads a text that is
// exactly a plain number as that number (coerce.js). No default stands in for a required input.
function compute(a) {
  const invalid = crossCheck(a);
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
  const credit = eta * thrust;
  const fNet = same(fEnv, credit) ? 0 : fEnv - credit;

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
    warnings.push('With station held, time to limit and lead-time margin are null. '
      + 'The EDS start offset is unavailable. The reported offset is the watch-circle radius.');
  } else {
    const remaining = rWatch - x0;
    if (remaining <= 0.0) {
      result = out('escalate', 0.0, x0, -tEds - tNow);
    } else {
      const acc = fNet / mEff;
      const speed = Math.sqrt(v0 ** 2 + 2 * acc * remaining);
      if (!Number.isFinite(speed)) throw new RefusedInput('the result is not finite; check the scale of the inputs');
      // Rationalize the positive root when subtracting v0 would lose precision.
      const tLimit = v0 > 0 ? 2 * remaining / (speed + v0) : (speed - v0) / acc;
      const tDisc = tLimit - tEds;
      const margin = tDisc - tNow;
      // Elapsed time changes the margin, never the location at the original deadline.
      const offset = exceeds(tLimit, tEds) ? x0 + v0 * tDisc + 0.5 * acc * tDisc ** 2 : x0;
      const status = atMost(tLimit, tEds + tNow) ? 'escalate' : 'drift_off';
      result = out(status, tLimit, offset, margin);
    }
    if (result.status === 'escalate') {
      warnings.push('Escalate. An EDS started now cannot finish before the watch-circle limit.'
        + (atMost(result.time_to_limit_s, tEds)
          ? ' The EDS start offset is unavailable. The reported offset is the initial offset.'
          : ' The reported EDS start offset is the threshold at the original deadline.'));
    }
  }
  if (!Object.values(result).every(v => v === null || typeof v === 'string' || Number.isFinite(v))) {
    throw new RefusedInput('the result is not finite; check the scale of the inputs');
  }

  return {
    result,
    method: 'Constant-acceleration drift from the offset at loss of position to the watch circle (digitalmodel '
      + 'drilling_riser.drift_off.drift_off_kinematics): f_net = f_env - eta T, a = f_net / m_eff, '
      + 'r_watch - x0 = v0 t + a t^2 / 2 with t measured from loss of position. The margin is t - t_eds - t_now. '
      + 'The EDS start offset is evaluated at t - t_eds when that time is positive and finite.',
    references: [
      'digitalmodel drilling_riser.drift_off.drift_off_kinematics (digitalmodel #9655, aceengineer-website #843)',
    ],
    assumptions: [
      'The watch-circle radius is the offset limit of the riser (from the user\'s own riser envelope analysis).',
      'The environmental force is the steady wind, wave-drift and current force on the vessel in the drift direction.',
      'The effective mass includes added mass in the drift direction.',
      'Station held assumes the available thrust can be regulated to balance the environmental force.',
    ],
    validity_range: [
      SCOPE,
      'Constant force and mass along one axis. The screen refuses trajectories that reach the negative limit first.',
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
      SCOPE,
      'The user supplies the watch-circle radius and environmental force.',
      'Constant force and mass along one axis. The screen refuses trajectories that reach the negative limit first.',
      'Station held requires zero initial velocity strictly inside the watch circle.',
    ],
  },
  catalog: {
    label: { text: 'DP drift-off', intro: 'find the time to the watch circle and the EDS margin after a DP vessel loses position' },
    page: {
      summary: 'Time from loss of position to the positive watch-circle limit, the remaining margin over the '
        + 'emergency disconnect sequence and the EDS start offset when a start window exists. '
        + 'This screen refuses earlier contact with the negative limit.',
      basis: 'constant-acceleration kinematics, as implemented by digitalmodel drilling_riser.drift_off',
      example: 'A drilling vessel of 10000000 kg effective mass loses position under a 36520 N environmental force. '
        + 'The watch circle is 113.2 m and the EDS takes 45 s. How long until it reaches the limit, and what margin is left?',
    },
  },
};
