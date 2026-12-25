'use strict';

// Property spec for mudmat_bearing_capacity; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  cases: r => {
    const b = uniform(r, 2, 8);
    const v = uniform(r, 200, 2000);
    const drained = r() < 0.3;
    return {
      width_b_m: b, length_l_m: b * uniform(r, 1, 3), embedment_depth_m: uniform(r, 0, 1), submerged_unit_weight_kn_m3: uniform(r, 5, 9),
      vertical_load_kn: v, horizontal_load_kn: v * uniform(r, 0, 0.3), moment_knm: v * b * uniform(r, 0, 0.1),
      ...(drained ? { condition: 'drained', friction_angle_deg: uniform(r, 25, 38) } : { condition: 'undrained', undrained_shear_strength_kpa: uniform(r, 5, 60) }),
    };
  },
  // Exception: the ultimate bearing pressure falls with length through the shape factors, while the capacity in kN rises.
  dirs: {
    width_b_m: ['+vertical_capacity_kn', '-bearing_utilisation'],
    length_l_m: ['+vertical_capacity_kn', '-bearing_utilisation'],
    embedment_depth_m: ['+vertical_capacity_kn', '-bearing_utilisation'],
    undrained_shear_strength_kpa: ['+vertical_capacity_kn', '+sliding_capacity_kn', '-bearing_utilisation', '-sliding_utilisation'],
    friction_angle_deg: ['+vertical_capacity_kn', '-bearing_utilisation'],
    horizontal_load_kn: ['-vertical_capacity_kn', '+bearing_utilisation', '+sliding_utilisation'],
    moment_knm: ['-vertical_capacity_kn', '+bearing_utilisation'],
  },
};
