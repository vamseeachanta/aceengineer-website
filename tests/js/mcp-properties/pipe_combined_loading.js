'use strict';

// Property spec for pipe_combined_loading; the format is in _helpers.js.
const { uniform, logUniform, pick } = require('./_helpers');

module.exports = {
  cases: r => {
    const d = logUniform(r, 0.1, 1);
    const smys = uniform(r, 290, 560);
    const pe = uniform(r, 0, 10);
    return { outside_diameter_m: d, wall_thickness_m: d / uniform(r, 10, 45), smys_mpa: smys, smts_mpa: smys * uniform(r, 1.05, 1.3), internal_pressure_mpa: pe + uniform(r, 0, 30), external_pressure_mpa: pe, effective_tension_kn: uniform(r, 0, 3000), load_condition: pick(r, ['operational', 'extreme', 'hydrotest']) };
  },
  // Exceptions: external pressure lowers the net internal pressure and so the utilisation; a larger diameter at the
  // same wall raises the pressure ratio and lowers the tension ratio, so the combined utilisation can move either way.
  dirs: {
    wall_thickness_m: ['-utilisation', '+burst_pressure_mpa', '+yield_tension_kn', 'v+pass_fail'],
    smys_mpa: ['-utilisation', 'v+pass_fail'],
    smts_mpa: ['-utilisation', 'v+pass_fail'],
    internal_pressure_mpa: ['+utilisation', 'v-pass_fail'],
    effective_tension_kn: ['+utilisation', 'v-pass_fail'],
  },
};
