'use strict';

// Refused inputs and overflow fields for spudcan_punch_through_risk_zone (read by tests/js/mcp-server.test.js).
module.exports = {
  badInputs: [
    ['a zero preload', a => { a.preload_kn = 0; }, /preload_kn: must be greater than 0/],
    ['a negative minimum capacity', a => { a.q_min_kn = -1; }, /q_min_kn: must be at least 0/],
    ['a spudcan diameter is not offered', a => { a.diameter_m = 12; }, /unknown field/],
    ['no peak capacity', a => { delete a.q_max_kn; }, /q_max_kn: field required/],
    ['preload as text', a => { a.preload_kn = 'about 35500'; }, /preload_kn: must be a number/],
    ['peak above range', a => { a.q_max_kn = 2e6; }, /q_max_kn: must be at most 1000000/],
  ],
  overflowFields: ['q_max_kn', 'preload_kn'],
};
