'use strict';

// Property spec for corrosion_capacity; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  cases: r => {
    const t = uniform(r, 0.2, 1);
    return { outside_diameter_in: uniform(r, 6, 48), wall_thickness_in: t, defect_depth_in: t * uniform(r, 0.05, 0.8), defect_length_in: logUniform(r, 0.5, 60), smts_psi: uniform(r, 50000, 90000), pipe_temperature_c: uniform(r, 0, 50) };
  },
  dirs: {
    outside_diameter_in: ['-capacity_pressure_psi'],
    wall_thickness_in: ['+capacity_pressure_psi'],
    defect_depth_in: ['-capacity_pressure_psi'],
    defect_length_in: ['-capacity_pressure_psi'],
    smts_psi: ['+capacity_pressure_psi'],
  },
};
