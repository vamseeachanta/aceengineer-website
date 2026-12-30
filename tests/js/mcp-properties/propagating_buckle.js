'use strict';

// Property spec for propagating_buckle; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  cases: r => {
    const d = logUniform(r, 0.1, 1.2);
    return { outside_diameter_m: d, wall_thickness_m: d / logUniform(r, 8, 60), smys_mpa: uniform(r, 240, 560), water_depth_m: uniform(r, 0, 3000), seawater_density_kg_m3: 1025 };
  },
  dirs: {
    // The two flags pass when false: the depth does not exceed the limit.
    outside_diameter_m: ['-propagating_buckle_pressure_mpa', '-arrestor_pressure_limit_mpa', '+external_to_propagating_ratio', 'v-depth_exceeds_transition'],
    wall_thickness_m: ['+propagating_buckle_pressure_mpa', '+arrestor_pressure_limit_mpa', '-external_to_propagating_ratio', 'v+depth_exceeds_transition', 'v+depth_exceeds_arrestor_limit'],
    smys_mpa: ['+propagating_buckle_pressure_mpa', '+arrestor_water_depth_limit_m', 'v+depth_exceeds_transition'],
    water_depth_m: ['+external_pressure_mpa', '+external_to_propagating_ratio', 'v-depth_exceeds_transition', 'v-depth_exceeds_arrestor_limit'],
  },
  scale: [{ by: { smys_mpa: 2 }, expect: { propagating_buckle_pressure_mpa: 2, transition_water_depth_m: 2 } }],
};
