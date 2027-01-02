'use strict';

// Refused inputs and overflow fields for mooring_chain_mbl (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing grade', a => { delete a.grade; }, /grade: field required/],
    ['missing link type', a => { delete a.link_type; }, /link_type: field required/],
    ['missing diameter', a => { delete a.diameter_mm; }, /diameter_mm: field required/],
    ['R6, not a grade of UR W22 Rev.6', a => { a.grade = 'R6'; }, /R6 is not a grade of IACS UR W22 Rev\.6/],
    ['a grade not in the rule', a => { a.grade = 'R2'; }, /grade "R2" is not covered/],
    ['an unknown link type', a => { a.link_type = 'open'; }, /link_type "open" is not covered/],
    ['a diameter below the table', a => { a.diameter_mm = 40; }, /diameter_mm must be from 50 to 222/],
    ['a diameter above range', a => { a.diameter_mm = SENTINEL; }, /diameter_mm/],
    ['a field the tool does not take', a => { a.mass_kg_per_m = 300; }, /unknown field/],
  ],
  overflowFields: ['diameter_mm'],
};
