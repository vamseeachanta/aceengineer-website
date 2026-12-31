'use strict';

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
    v0_mps: ['Drift speed at loss of position', 'v0', 'm/s'],
    t_now_s: ['Time elapsed', 't_now', 's'],
    f_net_n: ['Net drift force', 'F_net', 'N'],
    time_to_limit_s: ['Time to the watch circle', 't_limit', 's'],
    point_of_disconnect_m: ['Offset at which the EDS must start', 'x_EDS', 'm'],
    lead_time_margin_s: ['Lead-time margin', 't_margin', 's'],
  },
  plot: ({ q }) => ({
    checked: i => `Drift-off time to a ${q(i, 'r_watch_m')} watch circle`,
    still: 'the watch-circle radius from a riser envelope analysis, the environmental force, hull drag, riser restoring force and thruster ramp-down',
    limit: { none: 'No code limit is an input: the watch-circle radius and the EDS time come from the user.' },
    sweep: { input: 'f_env_n', span: [0.5, 2], y: 'time_to_limit_s' },
  }),
  answer: (i, r, n) => (r.status === 'station_held'
    ? 'The credited thrust holds station: the vessel does not drift off.'
    : `The vessel reaches the watch circle in ${n(r.time_to_limit_s)} s; the lead-time margin over the EDS is `
      + `${n(r.lead_time_margin_s)} s (status ${r.status}).`),
};
