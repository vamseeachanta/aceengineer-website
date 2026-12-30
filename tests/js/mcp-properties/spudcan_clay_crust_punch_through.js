'use strict';

// Property spec for spudcan_clay_crust_punch_through; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented thin stiff crusts over soft clay (crust 40-120 kPa over 10-35 kPa, within one diameter).
  cases: r => {
    const diameter = uniform(r, 10, 20);
    const crust = uniform(r, 1, 6);
    return {
      diameter_m: diameter,
      crust_thickness_m: crust,
      su_crust_kpa: uniform(r, 40, 120),
      su_soft_kpa: uniform(r, 10, 35),
      soft_bottom_m: crust + uniform(r, 10, 30),
      crust_weight_kn_m3: uniform(r, 6, 9),
      soft_weight_kn_m3: uniform(r, 5, 8),
      preload_kn: uniform(r, 10000, 100000),
    };
  },
  // Stronger soft clay never lowers the peak or the crust-base load; a larger preload never lowers its share of the peak.
  dirs: {
    su_soft_kpa: ['+peak_reaction_kn', '+interface_load_kn'],
    su_crust_kpa: ['+peak_reaction_kn'],
    preload_kn: ['+preload_to_peak_ratio'],
  },
};
