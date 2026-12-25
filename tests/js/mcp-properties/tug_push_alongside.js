'use strict';

// Property spec for tug_push_alongside; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented ships, loads and tugs; positive coefficients, tugs either side of midships.
  cases: r => ({
    ship_length_m: uniform(r, 80, 350),
    wind_speed_m_s: uniform(r, 0, 30),
    wind_area_m2: uniform(r, 500, 8000),
    wind_cy: uniform(r, 0.5, 1.2),
    wind_cn: uniform(r, 0, 0.1),
    current_speed_m_s: uniform(r, 0, 1.5),
    current_area_m2: uniform(r, 500, 6000),
    current_cy: uniform(r, 0.3, 1),
    current_cn: uniform(r, 0, 0.05),
    tug_fwd_m: uniform(r, 30, 120),
    tug_aft_m: uniform(r, 30, 120),
    bollard_pull_tf: uniform(r, 20, 100),
    push_fraction: uniform(r, 0.5, 1),
  }),
  // More wind or current raises the total load; more bollard pull raises the capacity per tug.
  dirs: {
    wind_speed_m_s: ['+lateral_force_kn', '+wind_force_kn'],
    current_speed_m_s: ['+lateral_force_kn', '+current_force_kn'],
    wind_area_m2: ['+wind_force_kn'],
    bollard_pull_tf: ['+push_capacity_per_tug_tf', '-tugs_needed_forward'],
  },
  // Loads scale with V^2; the push capacity is linear in the bollard pull.
  scale: [
    { by: { wind_speed_m_s: 2, current_speed_m_s: 2 }, expect: { lateral_force_kn: 4, yaw_moment_kn_m: 4 } },
    { by: { bollard_pull_tf: 1.5 }, expect: { push_capacity_per_tug_tf: 1.5, lateral_force_kn: 1 } },
  ],
};
