'use strict';

// Property spec for spudcan_punch_through; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented sand-over-clay profiles inside the Hu calibration (0.16 <= H/D <= 1.0), area matching the diameter.
  cases: r => {
    const diameter = uniform(r, 8, 20);
    return {
      spudcan_diameter_m: diameter,
      spudcan_area_m2: (Math.PI * diameter ** 2) / 4,
      sand_thickness_m: diameter * uniform(r, 0.2, 0.9),
      interface_su_kpa: uniform(r, 10, 80),
      clay_gradient_kpa_m: uniform(r, 0, 3),
      sand_weight_kn_m3: uniform(r, 8.5, 11),
      clay_weight_kn_m3: uniform(r, 6, 9),
      relative_density: uniform(r, 0.4, 0.9),
      preload_kn: uniform(r, 10000, 150000),
    };
  },
  // Stronger clay never lowers either reaction; a larger preload never lowers its share of the peak.
  dirs: {
    interface_su_kpa: ['+peak_load_kn', '+interface_load_kn'],
    preload_kn: ['+preload_utilisation_of_peak'],
    clay_weight_kn_m3: ['+interface_load_kn'],
  },
};
