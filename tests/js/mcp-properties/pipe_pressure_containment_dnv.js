'use strict';

// Property spec for pipe_pressure_containment_dnv; the format is in _helpers.js.
const { uniform, logUniform, pick } = require('./_helpers');

module.exports = {
  cases: r => {
    const d = logUniform(r, 0.1, 1);
    const smys = uniform(r, 290, 560);
    return { outside_diameter_m: d, wall_thickness_m: d / uniform(r, 10, 40), smys_mpa: smys, smts_mpa: smys * uniform(r, 1.05, 1.3), safety_class: pick(r, ['low', 'normal', 'high']), fabrication_tolerance_pct: uniform(r, 0, 15), corrosion_allowance_m: uniform(r, 0, 0.003), design_pressure_mpa: uniform(r, 1, 30) };
  },
  dirs: {
    outside_diameter_m: ['-maop_mpa', '-burst_resistance_mpa', '+design_pressure_to_maop', 'v-design_pressure_within_maop'],
    wall_thickness_m: ['+maop_mpa', '+burst_resistance_mpa', 'v+design_pressure_within_maop'],
    smys_mpa: ['+maop_mpa'],
    smts_mpa: ['+maop_mpa'],
    fabrication_tolerance_pct: ['-maop_mpa'],
    corrosion_allowance_m: ['-maop_mpa'],
    design_pressure_mpa: ['+design_pressure_to_maop', 'v-design_pressure_within_maop'],
  },
};
