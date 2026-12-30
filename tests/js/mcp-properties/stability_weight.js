'use strict';

// Property spec for stability_weight; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  cases: r => ({ submerged_weight_n_per_m: logUniform(r, 50, 5000), horizontal_peak_n_per_m: logUniform(r, 10, 2000), lift_peak_n_per_m: logUniform(r, 1, 1000), mu_soil: uniform(r, 0.2, 1), gamma_sc: uniform(r, 1, 1.5) }),
  dirs: {
    submerged_weight_n_per_m: ['-lateral_utilisation', '-vertical_utilisation', 'v+is_stable'],
    horizontal_peak_n_per_m: ['+lateral_utilisation', '+required_weight_n_per_m', 'v-is_stable'],
    lift_peak_n_per_m: ['+lateral_utilisation', '+vertical_utilisation', 'v-is_stable'],
    mu_soil: ['-lateral_utilisation', 'v+is_stable'],
    gamma_sc: ['+lateral_utilisation', '+vertical_utilisation', 'v-is_stable'],
  },
  scale: [{ by: { submerged_weight_n_per_m: 2, horizontal_peak_n_per_m: 2, lift_peak_n_per_m: 2 }, expect: { required_weight_n_per_m: 2, lateral_utilisation: 1, vertical_utilisation: 1 } }],
};
