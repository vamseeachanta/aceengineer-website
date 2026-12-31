'use strict';

// Refused inputs for bsee_field_reserves (read by tests/js/mcp-server.test.js). The example is field MC807.
module.exports = {
  badInputs: [
    ['missing field', a => { delete a.field; }, /field: field required/],
    ['digits only', a => { a.field = '807'; }, /field: must match the pattern/],
    ['a field name in words', a => { a.field = 'Mars-Ursa'; }, /field: must match the pattern/],
    ['a code that is too long', a => { a.field = 'MC 807       '; }, /field: must have at most 12 characters/],
    ['a number in place of a string', a => { a.field = 807; }, /field: must be string/],
    ['a partial code', a => { a.field = 'MC80'; }, /MC80 is not one field code; \d+ fields match/],
    ['an unknown code', a => { a.field = 'QQ123'; }, /No field QQ123 in the BOEM reserve history/],
    ['a field the tool does not take', a => { a.year = 2020; }, /unknown field/],
  ],
  overflowFields: [],
  uncited: true,
};
