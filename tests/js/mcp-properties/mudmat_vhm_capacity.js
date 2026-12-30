'use strict';

// Property spec for mudmat_vhm_capacity; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented skirted bases on clay with su rising with depth, loads inside the base; overturning and fit-range refusals are skipped.
  cases: r => {
    const width = uniform(r, 3, 8);
    const vertical = uniform(r, 300, 2000);
    return {
      width_b_m: width,
      length_l_m: width * uniform(r, 1, 2),
      embedment_depth_m: uniform(r, 0, 1),
     
      undrained_shear_strength_kpa: uniform(r, 3, 20),
      su_gradient_kpa_per_m: uniform(r, 0.5, 3),
      vertical_load_kn: vertical,
      horizontal_load_kn: uniform(r, 0, 100),
      moment_knm: vertical * width * uniform(r, 0, 0.2),
      moment_other_axis_knm: vertical * width * uniform(r, 0, 0.2),
    };
  },
  // A larger moment never raises the capacity; a stronger mudline clay never lowers it.
  dirs: {
    moment_knm: ['+bearing_utilisation'],
    moment_other_axis_knm: ['+bearing_utilisation'],
    undrained_shear_strength_kpa: ['+vertical_capacity_kn', '+sliding_capacity_kn'],
    horizontal_load_kn: ['+sliding_utilisation'],
  },
};
