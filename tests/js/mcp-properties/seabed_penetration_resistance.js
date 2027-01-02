'use strict';

// Property spec for seabed_penetration_resistance; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented pipes on soft to firm clay over the paper's typical (a, b, Kmax) ranges and beyond.
  cases: r => ({
    pipe_penetration_m: uniform(r, 0.001, 1),
    contact_diameter_m: uniform(r, 0.1, 1.5),
    su_mudline_kpa: uniform(r, 0.5, 20),
    su_gradient_kpa_per_m: uniform(r, 0, 5),
    bearing_a: uniform(r, 4, 8),
    bearing_b: uniform(r, 0.15, 0.35),
    k_max: uniform(r, 100, 300),
  }),
  // Deeper penetration and stronger clay raise the resistance; a stiffer response raises it towards Pu.
  dirs: {
    pipe_penetration_m: ['+resistance_kn_per_m', '+ultimate_resistance_kn_per_m', '+bearing_factor'],
    su_mudline_kpa: ['+resistance_kn_per_m', '+ultimate_resistance_kn_per_m'],
    su_gradient_kpa_per_m: ['+resistance_kn_per_m'],
    k_max: ['+resistance_kn_per_m', '+secant_stiffness_kpa'],
    bearing_a: ['+bearing_factor', '+resistance_kn_per_m'],
  },
};
