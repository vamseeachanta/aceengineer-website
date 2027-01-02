'use strict';

const { validate } = require('../../../mcp-server/validate');
const { exceeds, same } = require('../../../mcp-server/limits');
const { RefusedInput } = require('../../../mcp-server/tools/common');
const { crossCheck } = require('../../../mcp-server/tools/dp-drift-off-screen');

// Report entries for dp_drift_off_screen (format in README.md).
module.exports = {
  labels: {
    r_watch_m: ['Watch-circle radius', 'r_watch', 'm'],
    f_env_n: ['Environmental force', 'F_env', 'N'],
    m_eff_kg: ['Effective mass with added mass', 'm_eff', 'kg'],
    t_eds_s: ['Emergency disconnect sequence time', 't_EDS', 's'],
    surviving_thrust_n: ['Surviving thrust', 'T', 'N'],
    thrust_efficiency_frac: ['Thrust credit', 'η', '—'],
    x0_m: ['Offset at loss of position', 'x0', 'm'],
    v0_mps: ['Signed velocity at loss of position', 'v0', 'm/s'],
    t_now_s: ['Time elapsed since loss of position', 't_now', 's'],
    f_net_n: ['Net drift force', 'F_net', 'N'],
    time_to_limit_s: ['Time from loss of position to the watch circle', 't_limit', 's'],
    point_of_disconnect_m: ['Reported offset (see summary)', 'x', 'm'],
    lead_time_margin_s: ['Lead-time margin', 't_margin', 's'],
  },
  plot: ({ q }) => ({
    checked: i => `Drift-off time to a ${q(i, 'r_watch_m')} watch circle`,
    still: 'the watch-circle radius from a riser envelope analysis, the environmental force, hull drag, riser restoring force and thruster ramp-down',
    limit: { none: 'No code limit is an input: the watch-circle radius and the EDS time come from the user.' },
    sweep: { input: 'f_env_n', span: [0.5, 2], y: 'time_to_limit_s' },
  }),
  // Saved screen inputs and result, plus the shared number formatter. Only station held has null times.
  answer(i, r, n) {
    const held = r?.status === 'station_held';
    const fields = {
      status: { enum: ['station_held', 'drift_off', 'escalate'] },
      f_net_n: { type: 'number' },
      time_to_limit_s: held ? { type: 'null' } : { type: 'number', minimum: 0 },
      lead_time_margin_s: { type: held ? 'null' : 'number' },
      point_of_disconnect_m: { type: 'number' },
    };
    const invalid = crossCheck(i) || validate({ type: 'object', required: Object.keys(fields), properties: fields }, r);
    if (invalid) throw new RefusedInput(invalid);
    if (held) {
      return 'The credited thrust holds station. The EDS start offset is unavailable. The reported offset is the watch-circle radius.';
    }
    const limit = r.time_to_limit_s;
    const now = i.t_now_s ?? 0;
    const left = same(limit, now) ? 0 : limit - now;
    const relative = left > 0 ? `${n(left)} s remain` : left < 0 ? `${n(-left)} s ago` : 'at the limit now';
    const crossing = limit === 0
      ? 'The vessel was already at or beyond the watch circle at loss of position.'
      : `The watch-circle crossing is ${n(limit)} s after loss of position (${relative}).`;
    const offset = exceeds(limit, i.t_eds_s)
      ? `The EDS start offset at the deadline is ${n(r.point_of_disconnect_m)} m.`
      : 'The EDS start offset is unavailable. The reported offset is the initial offset.';
    const margin = same(limit, i.t_eds_s + now) ? 0 : r.lead_time_margin_s;
    return `${crossing} The EDS margin is ${n(margin)} s (status ${r.status}). ${offset}`;
  },
};
