'use strict';

// Property spec for weather_window; the format is in _helpers.js.
const { uniform, pick, notAbove } = require('./_helpers');

module.exports = {
  cases: r => ({ hs_series_m: Array.from({ length: 8 + Math.floor(r() * 40) }, () => +uniform(r, 0.3, 4).toFixed(2)), time_step_hours: pick(r, [0.5, 1, 3, 6]), hs_limit_m: uniform(r, 0.5, 3.5), required_duration_hours: pick(r, [3, 6, 12, 24]), required_workability_pct: uniform(r, 0, 60) }),
  dirs: {
    hs_limit_m: ['+workability_pct', '+calm_hours_pct', '+longest_window_hours', 'v+operation_fits_a_window', 'v+pass_fail'],
    required_duration_hours: ['-workability_pct', 'v-operation_fits_a_window', 'v-pass_fail'],
    required_workability_pct: ['v-pass_fail'],
  },
  step: { required_duration_hours: x => x + 3 },
  paths: [
    args => ({ args: { ...args, hs_series_m: args.hs_series_m.map(h => h * 1.1) }, check: (a, b) => notAbove(b.workability_pct, a.workability_pct) && notAbove(b.calm_hours_pct, a.calm_hours_pct) }),
  ],
};
