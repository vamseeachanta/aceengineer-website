'use strict';

// Property spec for dp_drift_off_screen; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  // Invented drift-offs from rest: watch circles of 30 m to 200 m, forces of 20 kN to 2 MN on 1e7 kg to 2e8 kg,
  // EDS of 20 s to 60 s, no thrust credit.
  cases: r => ({
    r_watch_m: uniform(r, 30, 200),
    f_env_n: logUniform(r, 2e4, 2e6),
    m_eff_kg: logUniform(r, 1e7, 2e8),
    t_eds_s: uniform(r, 20, 60),
  }),
  // More force or a smaller mass shortens the time to the limit; a larger watch circle lengthens it.
  dirs: {
    f_env_n: ['-time_to_limit_s'],
    m_eff_kg: ['+time_to_limit_s'],
    r_watch_m: ['+time_to_limit_s'],
  },
  // From rest, t = sqrt(2 r m / F): four times the watch circle doubles the time.
  scale: [
    { by: { r_watch_m: 4 }, expect: { time_to_limit_s: 2, f_net_n: 1 } },
  ],
};
