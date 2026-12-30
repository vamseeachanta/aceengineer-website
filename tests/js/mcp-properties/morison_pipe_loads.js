'use strict';

// Property spec for morison_pipe_loads; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  cases: r => ({ coated_diameter_m: logUniform(r, 0.1, 2), water_velocity_m_s: uniform(r, 0.05, 3), water_acceleration_m_s2: uniform(r, 0.05, 3), water_density_kg_m3: 1025, cd: uniform(r, 0.7, 1.2), cm: uniform(r, 1.5, 3.3), cl: uniform(r, 0, 1) }),
  // Velocity and acceleration are signed; the directions hold for the positive values drawn here.
  dirs: {
    coated_diameter_m: ['+drag_n_per_m', '+inertia_n_per_m', '+lift_n_per_m'],
    water_velocity_m_s: ['+drag_n_per_m', '+lift_n_per_m'],
    water_acceleration_m_s2: ['+inertia_n_per_m'],
    cd: ['+drag_n_per_m'], cm: ['+inertia_n_per_m'], cl: ['+lift_n_per_m'],
  },
  scale: [
    { by: { water_density_kg_m3: 1.01 }, expect: { drag_n_per_m: 1.01, inertia_n_per_m: 1.01, lift_n_per_m: 1.01 } },
    { by: { water_velocity_m_s: 2 }, expect: { drag_n_per_m: 4, lift_n_per_m: 4, inertia_n_per_m: 1 } },
    { by: { coated_diameter_m: 2 }, expect: { drag_n_per_m: 2, inertia_n_per_m: 4 } },
  ],
};
