'use strict';

// Refused inputs and overflow fields for landing_string_screen (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['no sections', a => { a.sections = []; }, /sections: must have at least 1 items/],
    ['no gravity: an input, never assumed', a => { delete a.g_m_s2; }, /g_m_s2: field required/],
    ['a zero length', a => { a.sections[1].length_m = 0; }, /sections\.1\.length_m: must be above 0/],
    ['a negative wall', a => { a.sections[0].wall_m = -0.0127; }, /sections\.0\.wall_m: must be above 0/],
    ['a wall of half the diameter', a => { a.sections[0].wall_m = 0.0842; }, /sections\.0\.wall_m: must be less than half od_m/],
    ['diameter in millimetres', a => { a.sections[0].od_m = 168.275; }, /sections\.0\.od_m: must be at most 1/],
    ['a negative overpull', a => { a.overpull_n = -1000; }, /overpull_n: must be at least 0/],
    ['bore fluid as specific gravity times 1,000 twice', a => { a.bore_kg_m3 = 1.1e6; }, /bore_kg_m3: must be at most 3,?000/],
    ['length as text', a => { a.sections[0].length_m = 'about 1200'; }, /length_m: must be a number/],
    ['gravity above range', a => { a.g_m_s2 = SENTINEL; }, /g_m_s2: must be at most 9.9/],
    ['a payload basis field is not offered', a => { a.payload_basis = 'in_air'; }, /unknown field/],
  ],
  overflowFields: ['payload_n', 'overpull_n'],
};
