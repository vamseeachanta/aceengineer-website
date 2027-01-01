'use strict';

// Refused inputs and overflow fields for hole_stress_concentration (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['no shape', a => { delete a.shape; }, /shape: field required/],
    ['a square hole', a => { a.shape = 'square'; }, /shape/],
    ['an ellipse without its second axis', a => { delete a.semi_axis_b_mm; }, /an ellipse needs semi_axis_b_mm/],
    ['a circle with two different axes', a => { a.shape = 'circle'; }, /a circle takes one radius/],
    ['a zero semi-axis', a => { a.semi_axis_a_mm = 0; }, /semi_axis_a_mm: must be greater than 0/],
    ['an angle above 180 degrees', a => { a.load_angle_deg = 270; }, /load_angle_deg: must be at most 180/],
    ['stress as text', a => { a.remote_stress_mpa = 'about 100'; }, /remote_stress_mpa: must be a number/],
    ['stress above range', a => { a.remote_stress_mpa = SENTINEL; }, /remote_stress_mpa: must be at most 10000/],
    ['a plate narrower than the hole', a => { a.plate_width_mm = 30; }, /must exceed the hole width across the load/],
    ['a finite-width correction is not offered', a => { a.finite_width_correction = true; }, /unknown field/],
  ],
  overflowFields: ['semi_axis_a_mm', 'remote_stress_mpa', 'plate_width_mm'],
};
