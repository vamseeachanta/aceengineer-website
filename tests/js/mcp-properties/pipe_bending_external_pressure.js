'use strict';

// Property spec for pipe_bending_external_pressure; the format is in _helpers.js.
const { uniform, logUniform, pick } = require('./_helpers');

module.exports = {
  cases: r => {
    const d = logUniform(r, 0.1, 1);
    return { outside_diameter_m: d, wall_thickness_m: d / uniform(r, 10, 45), smys_mpa: uniform(r, 290, 560), external_pressure_mpa: uniform(r, 0, 20), internal_pressure_mpa: 0, bending_strain_percent: uniform(r, 0, 0.5), ovality_percent: uniform(r, 0, 2), manufacturing: pick(r, ['seamless', 'erw', 'dsaw']), load_condition: pick(r, ['installation', 'in_place']) };
  },
  dirs: {
    outside_diameter_m: ['+utilisation', 'v-pass_fail'],
    wall_thickness_m: ['-utilisation', '+collapse_pressure_mpa', 'v+pass_fail'],
    smys_mpa: ['-utilisation', 'v+pass_fail'],
    external_pressure_mpa: ['+utilisation', 'v-pass_fail'],
    bending_strain_percent: ['+utilisation', 'v-pass_fail'],
    ovality_percent: ['+utilisation', 'v-pass_fail'],
  },
};
