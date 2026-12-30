'use strict';

// Property spec for pipe_burst; the format is in _helpers.js.
const { uniform, logUniform, pick } = require('./_helpers');

module.exports = {
  cases: r => {
    const smys = uniform(r, 200, 700);
    const base = { outside_diameter_m: logUniform(r, 0.05, 1.5), smys_mpa: smys, smts_mpa: smys * uniform(r, 1.05, 1.4) };
    base.wall_thickness_m = base.outside_diameter_m / logUniform(r, 5, 80);
    if (r() < 0.6) Object.assign(base, { burst_design_factor: pick(r, [0.75, 0.9]), net_internal_pressure_mpa: uniform(r, 1, 40), pressure_type: pick(r, ['hydrostatic_test', 'design_pressure', 'incidental_pressure']) });
    return base;
  },
  dirs: {
    outside_diameter_m: ['-burst_pressure_mpa', '+utilisation', 'v-pass_fail'],
    wall_thickness_m: ['+burst_pressure_mpa', '-utilisation', 'v+pass_fail'],
    smys_mpa: ['+burst_pressure_mpa', '-utilisation'],
    smts_mpa: ['+burst_pressure_mpa', '-utilisation'],
    net_internal_pressure_mpa: ['+utilisation', 'v-pass_fail'],
    burst_design_factor: ['-utilisation', 'v+pass_fail'],
  },
  scale: [{ by: { smys_mpa: 2, smts_mpa: 2 }, expect: { burst_pressure_mpa: 2 } }],
};
