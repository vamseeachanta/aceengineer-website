'use strict';

// Property spec for slay_strain; the format is in _helpers.js.
const { uniform, logUniform, pick } = require('./_helpers');

module.exports = {
  cases: r => {
    const d = logUniform(r, 0.15, 0.9);
    return { outside_diameter_m: d, sagbend_radius_m: d * logUniform(r, 150, 1500), overbend_radius_m: d * logUniform(r, 150, 1500), wall_thickness_m: d / uniform(r, 12, 45), smys_mpa: uniform(r, 290, 560), sagbend_water_depth_m: uniform(r, 0, 1500), overbend_water_depth_m: 0, ovality_percent: uniform(r, 0, 2), manufacturing: pick(r, ['seamless', 'erw', 'dsaw']), strain_amplification_factor: uniform(r, 1, 1.3), bending_safety_factor: uniform(r, 1.5, 3) };
  },
  dirs: {
    sagbend_radius_m: ['-sagbend_utilisation', 'v+pass_fail'],
    overbend_radius_m: ['-overbend_utilisation', 'v+pass_fail'],
    wall_thickness_m: ['-sagbend_utilisation', '-overbend_utilisation', 'v+pass_fail'],
    smys_mpa: ['-sagbend_utilisation', '-overbend_utilisation', 'v+pass_fail'],
    sagbend_water_depth_m: ['+sagbend_utilisation', 'v-pass_fail'],
    ovality_percent: ['+sagbend_utilisation', '+overbend_utilisation', 'v-pass_fail'],
    strain_amplification_factor: ['+sagbend_utilisation', '+overbend_utilisation', 'v-pass_fail'],
    bending_safety_factor: ['+sagbend_utilisation', '+overbend_utilisation', 'v-pass_fail'],
  },
};
