'use strict';

// Refused inputs and overflow fields for slay_strain (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing overbend radius', a => { delete a.overbend_radius_m; }, /overbend_radius_m: field required/],
    ['unknown allowable strain', a => { a.allowable_strain = 0.003; }, /unknown field/],
    ['zero sagbend radius', a => { a.sagbend_radius_m = 0; }, /sagbend_radius_m: must be at least 0.1/],
    ['negative overbend radius', a => { a.overbend_radius_m = -150; }, /overbend_radius_m: must be at least 0.1/],
    ['radius above range', a => { a.sagbend_radius_m = 1e6; }, /sagbend_radius_m: must be at most 100000/],
    ['diameter above range', a => { a.outside_diameter_m = SENTINEL; }, /outside_diameter_m: must be at most 5/],
    ['text radius', a => { a.overbend_radius_m = '150'; }, /overbend_radius_m: must be a number/],
    ['overbend radius below 10 D', a => { a.overbend_radius_m = 3; }, /at least 10 times outside_diameter_m/],
  ],
  overflowFields: ['sagbend_radius_m'],
};
