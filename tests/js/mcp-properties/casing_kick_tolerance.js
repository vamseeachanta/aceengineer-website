'use strict';

// Property spec for casing_kick_tolerance; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  cases: r => {
    const shoe = uniform(r, 3000, 12000);
    const pore = uniform(r, 9, 15);
    return { shoe_depth_ft: shoe, section_bottom_depth_ft: shoe + uniform(r, 300, 4000), pore_emw_at_bottom_ppg: pore, fracture_emw_at_shoe_ppg: pore + uniform(r, 0.8, 3), trip_margin_ppg: uniform(r, 0, 0.5), kick_margin_ppg: uniform(r, 0, 1), kick_intensity_ppg: uniform(r, 0, 1), influx_density_ppg: uniform(r, 1, 3), hole_diameter_in: pick(r, [8.5, 12.25, 17.5]), pipe_diameter_in: 5, minimum_volume_bbl: uniform(r, 0, 50) };
  },
  dirs: {
    fracture_emw_at_shoe_ppg: ['+shoe_margin_psi', '+kick_tolerance_bbl', 'v+pass_fail', 'v+shoe_margin_pass_fail', 'v+volume_pass_fail'],
    pore_emw_at_bottom_ppg: ['-shoe_margin_psi', '-kick_tolerance_bbl', 'v-pass_fail'],
    trip_margin_ppg: ['-shoe_margin_psi', '-kick_tolerance_bbl', 'v-pass_fail'],
    kick_margin_ppg: ['v-shoe_margin_pass_fail', 'v-pass_fail'],
    kick_intensity_ppg: ['-kick_tolerance_bbl', 'v-volume_pass_fail', 'v-pass_fail'],
    minimum_volume_bbl: ['v-volume_pass_fail', 'v-pass_fail'],
    hole_diameter_in: ['+annular_capacity_bbl_ft'],
  },
};
