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
    outside_diameter_m: ['-allowable_design_pressure_mpa', '-burst_resistance_mpa', '+design_pressure_to_allowable', 'v-design_pressure_within_allowable'],
    wall_thickness_m: ['+allowable_design_pressure_mpa', '+burst_resistance_mpa', 'v+design_pressure_within_allowable'],
    smys_mpa: ['+allowable_design_pressure_mpa'],
    smts_mpa: ['+allowable_design_pressure_mpa'],
    fabrication_tolerance_pct: ['-allowable_design_pressure_mpa'],
    corrosion_allowance_m: ['-allowable_design_pressure_mpa'],
    design_pressure_mpa: ['+design_pressure_to_allowable', 'v-design_pressure_within_allowable'],
  },
};
