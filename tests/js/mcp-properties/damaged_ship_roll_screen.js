'use strict';

// Property spec for damaged_ship_roll_screen; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // The closed-form case of digitalmodel #9478 with the wave height and damping varied; the roll stays linear.
  cases: r => ({
    displacement_t: 1000,
    damping_ratio: uniform(r, 0.05, 0.2),
    effective_radius_m: Math.sqrt(4.9),
    wave_height_m: uniform(r, 0.01, 0.1),
    wave_period_s: 2 * Math.PI / Math.sqrt(9.81 / 5),
    heading_deg: 90,
    speed_m_s: 0,
    floodwater: {
      length_m: 1500 / Math.PI ** 3, breadth_m: Math.PI, depth_m: Math.atanh(0.8),
      permeability: 0.8, density_kg_m3: 1000, slosh_damping_ratio: 0.25,
    },
    damaged_gm_m: 1,
    linear_limit_deg: 10,
  }),
  // The linear roll is proportional to the wave height; more damping cannot raise it.
  scale: [{ by: { wave_height_m: 0.5 }, expect: { roll_amplitude_deg: 0.5, wave_moment_nm: 0.5 } }],
  dirs: {
    wave_height_m: ['+roll_amplitude_deg', '+wave_moment_nm'],
    damping_ratio: ['-roll_amplitude_deg'],
  },
};
