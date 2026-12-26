'use strict';

// Property spec for tug_push_alongside; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented ships, loads and tugs; positive coefficients, tugs either side of midships and on the ship
  // (0.15 to 0.45 of the length from midships, as the engine requires them within length / 2).
  cases: r => {
    const length = uniform(r, 80, 350);
    return {
      length_m: length,
      wind_m_s: uniform(r, 0, 30),
      wind_area_m2: uniform(r, 500, 8000),
      wind_cy: uniform(r, 0.5, 1.2),
      wind_cn: uniform(r, 0, 0.1),
      cur_m_s: uniform(r, 0, 1.5),
      cur_area_m2: uniform(r, 500, 6000),
      cur_cy: uniform(r, 0.3, 1),
      cur_cn: uniform(r, 0, 0.05),
      fwd_m: uniform(r, 0.15, 0.45) * length,
      aft_m: uniform(r, 0.15, 0.45) * length,
      bollard_tf: uniform(r, 20, 100),
      push_frac: uniform(r, 0.5, 1),
    };
  },
  // More wind or current raises the total load; more bollard pull raises the capacity per tug.
  dirs: {
    wind_m_s: ['+lateral_force_kn', '+wind_force_kn'],
    cur_m_s: ['+lateral_force_kn', '+current_force_kn'],
    wind_area_m2: ['+wind_force_kn'],
    bollard_tf: ['+push_capacity_per_tug_tf', '-tugs_needed_forward'],
  },
  // Loads scale with V^2; the push capacity is linear in the bollard pull.
  scale: [
    { by: { wind_m_s: 2, cur_m_s: 2 }, expect: { lateral_force_kn: 4, yaw_moment_kn_m: 4 } },
    { by: { bollard_tf: 1.5 }, expect: { push_capacity_per_tug_tf: 1.5, lateral_force_kn: 1 } },
  ],
};
