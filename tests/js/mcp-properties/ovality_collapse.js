'use strict';

// Property spec for ovality_collapse; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  cases: r => {
    const d = logUniform(r, 0.1, 1.2);
    return { outside_diameter_m: d, wall_thickness_m: d / logUniform(r, 8, 50), smys_mpa: uniform(r, 240, 560), youngs_modulus_mpa: 207000, poisson_ratio: 0.3, ovality_fraction: uniform(r, 0.001, 0.05) };
  },
  dirs: {
    outside_diameter_m: ['-collapse_pressure_mpa'],
    wall_thickness_m: ['+collapse_pressure_mpa'],
    smys_mpa: ['+collapse_pressure_mpa'],
    youngs_modulus_mpa: ['+collapse_pressure_mpa'],
    ovality_fraction: ['-collapse_pressure_mpa'],
  },
};
