'use strict';

// Property spec for pipe_collapse; the format is in _helpers.js.
const { uniform, logUniform, pick } = require('./_helpers');

module.exports = {
  cases: r => {
    const d = logUniform(r, 0.1, 1.2);
    const base = { outside_diameter_m: d, wall_thickness_m: d / logUniform(r, 8, 60), smys_mpa: uniform(r, 240, 560), youngs_modulus_mpa: uniform(r, 195000, 215000), poisson_ratio: 0.3 };
    // The collapse check holds E and nu at the fixed values of the digitalmodel check.
    if (r() < 0.6) Object.assign(base, { youngs_modulus_mpa: 207000, manufacturing: pick(r, ['seamless', 'ERW', 'DSAW']), water_depth_m: uniform(r, 0, 3000) });
    return base;
  },
  dirs: {
    outside_diameter_m: ['-collapse_pressure_mpa', '-yield_pressure_mpa', '-elastic_collapse_pressure_mpa', 'v-pass_fail'],
    wall_thickness_m: ['+collapse_pressure_mpa', '+yield_pressure_mpa', '+elastic_collapse_pressure_mpa', 'v+pass_fail'],
    smys_mpa: ['+collapse_pressure_mpa', 'v+pass_fail'],
    youngs_modulus_mpa: ['+collapse_pressure_mpa'],
    water_depth_m: ['v-pass_fail'],
  },
};
