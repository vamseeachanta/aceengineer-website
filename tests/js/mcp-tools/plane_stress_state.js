'use strict';

// Refused inputs and overflow fields for plane_stress_state (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['no shear stress', a => { delete a.tau_xy_mpa; }, /tau_xy_mpa: field required/],
    ['no sigma_x', a => { delete a.sigma_x_mpa; }, /sigma_x_mpa: field required/],
    ['a zero allowable', a => { a.allowable_mpa = 0; }, /allowable_mpa: must be greater than 0/],
    ['a negative allowable', a => { a.allowable_mpa = -250; }, /allowable_mpa: must be greater than 0/],
    ['stress as text', a => { a.sigma_y_mpa = 'about 20'; }, /sigma_y_mpa: must be a number/],
    ['stress above range', a => { a.sigma_x_mpa = SENTINEL; }, /sigma_x_mpa: must be at most 10000/],
    ['an angle beyond one turn', a => { a.element_angle_deg = 400; }, /element_angle_deg: must be at most 360/],
    ['a through-thickness stress is not taken', a => { a.sigma_z_mpa = 5; }, /unknown field/],
  ],
  overflowFields: ['sigma_x_mpa', 'sigma_y_mpa', 'tau_xy_mpa', 'allowable_mpa'],
};
