'use strict';

// Refused inputs and overflow fields for spudcan_punch_through (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['sand thicker than the diameter', a => { a.sand_thickness_m = 13; }, /0\.16 <= H\/D <= 1\.0/],
    ['sand thinner than 0.16 D', a => { a.sand_thickness_m = 1; }, /0\.16 <= H\/D <= 1\.0/],
    ['area not matching the diameter', a => { a.spudcan_area_m2 = 200; }, /differ by more than 2 percent/],
    ['relative density in percent', a => { a.relative_density = 63.7; }, /relative_density: must be at most 1/],
    ['a method assumption is not an input', a => { a.critical_state_friction_deg = 33; }, /unknown field/],
    ['no preload', a => { delete a.preload_kn; }, /preload_kn: field required/],
    ['preload as text', a => { a.preload_kn = 'about 35600'; }, /preload_kn: must be a number/],
    ['diameter above range', a => { a.spudcan_diameter_m = SENTINEL; }, /spudcan_diameter_m: must be at most 30/],
    ['a tip-offset field is not offered', a => { a.tip_to_bearing_m = 1; }, /unknown field/],
  ],
  overflowFields: ['preload_kn', 'interface_su_kpa'],
};
