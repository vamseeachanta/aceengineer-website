'use strict';

// Property spec for lazy_wave_riser_shape; the format is in _helpers.js.
const { logUniform, uniform } = require('./_helpers');

module.exports = {
  // Invented risers: 5 to 20 deg from vertical, 800 m to 2,500 m hang-off to seabed, sag bend 100 m to 300 m and
  // hog bend 50 m to 300 m above it, bare 300 N/m to 3,000 N/m, net uplift 100 N/m to 2,000 N/m over the buoyed length.
  cases: r => {
    const sag = uniform(r, 100, 300);
    return {
      hangoff_angle_deg: uniform(r, 5, 20),
      hangoff_to_seabed_m: uniform(r, 800, 2500),
      sag_bend_above_seabed_m: sag,
      hog_bend_above_seabed_m: sag + uniform(r, 50, 300),
      bare_weight_n_m: logUniform(r, 300, 3000),
      buoyed_net_uplift_n_m: logUniform(r, 100, 2000),
    };
  },
  dirs: {
    hangoff_to_seabed_m: ['+top_tension_n', '+total_arc_length_m'],
    hangoff_angle_deg: ['+sag_bend_radius_m'],
  },
  scale: [
    { by: { bare_weight_n_m: 2, buoyed_net_uplift_n_m: 2 }, expect: { top_tension_n: 2, sag_bend_radius_m: 1, hog_bend_radius_m: 1 } },
  ],
};
