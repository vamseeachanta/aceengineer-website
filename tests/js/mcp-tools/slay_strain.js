'use strict';

// Refused inputs and overflow fields for slay_strain (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing overbend radius', a => { delete a.overbend_radius_m; }, /overbend_radius_m: field required/],
    ['unknown allowable strain', a => { a.allowable_strain = 0.003; }, /unknown field/],
    ['safety factor missing', a => { delete a.bending_safety_factor; }, /also needs bending_safety_factor; it has no defaults/],
    ['only the wall given', a => {
      for (const key of Object.keys(a)) if (!/^(outside|sagbend_radius|overbend_radius|wall)/.test(key)) delete a[key];
    }, /also needs smys_mpa, sagbend_water_depth_m, .*bending_safety_factor/],
    ['safety factor below 1', a => { a.bending_safety_factor = 0.5; }, /bending_safety_factor: must be at least 1/],
    ['amplification below 1', a => { a.strain_amplification_factor = 0.9; }, /strain_amplification_factor: must be at least 1/],
    ['D/t above 50', a => { a.wall_thickness_m = 0.01; }, /must not exceed 50/],
    ['zero bore', a => { a.wall_thickness_m = 0.25; a.outside_diameter_m = 0.5; }, /must exceed twice wall_thickness_m/],
    ['zero sagbend radius', a => { a.sagbend_radius_m = 0; }, /sagbend_radius_m: must be at least 0.1/],
    ['negative overbend radius', a => { a.overbend_radius_m = -150; }, /overbend_radius_m: must be at least 0.1/],
    ['radius above range', a => { a.sagbend_radius_m = 1e6; }, /sagbend_radius_m: must be at most 100000/],
    ['diameter above range', a => { a.outside_diameter_m = SENTINEL; }, /outside_diameter_m: must be at most 5/],
    ['text radius', a => { a.overbend_radius_m = 'about 150'; }, /overbend_radius_m: must be a number/],
    ['overbend radius below 10 D', a => { a.overbend_radius_m = 3; }, /at least 10 times outside_diameter_m/],
  ],
  overflowFields: ['sagbend_radius_m'],
};
