'use strict';

// Refused inputs and overflow fields for casing_seat_selection (read by tests/js/mcp-server.test.js).

// No default exists for a design decision: leaving one out is refused.
const required = ['trip_margin_ppg', 'kick_margin_ppg', 'td_ft'];

module.exports = {
  badInputs: [
    ...required.map(field => [`missing ${field}`, a => { delete a[field]; }, new RegExp(`${field}: field required`)]),
    ['mud weight given directly', a => { a.mud_weight_ppg = 15.5; }, /unknown field/],
    ['one knot only', a => { a.depths_ft = [0]; a.pore_ppg = [9]; a.fracture_ppg = [12]; }, /depths_ft/],
    ['knots out of order', a => { a.depths_ft = [0, 10000, 5000, 15000]; }, /strictly increasing/],
    ['fracture below pore', a => { a.fracture_ppg = [10, 8, 15.5, 17]; }, /must not be below pore_ppg/],
    ['TD below the profile', a => { a.td_ft = 16000; }, /td_ft must be deeper than the first knot/],
    ['negative margin', a => { a.kick_margin_ppg = -0.5; }, /kick_margin_ppg: must be at least 0/],
    ['gradient in kg/m3', a => { a.pore_ppg = [1030, 1080, 1440, 1680]; }, /pore_ppg/],
    ['text depth', a => { a.td_ft = 'about 15000'; }, /td_ft: must be a number/],
    ['window cannot hold the mud', a => { a.kick_margin_ppg = 3.5; }, /no seat can hold this section/],
  ],
  overflowFields: ['td_ft'],
};
