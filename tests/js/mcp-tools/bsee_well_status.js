'use strict';

// Refused inputs for bsee_well_status (read by tests/js/mcp-server.test.js). The example is API-12 608124005900.
module.exports = {
  badInputs: [
    ['missing api', a => { delete a.api; }, /api: field required/],
    ['an 11-digit api', a => { a.api = '60812400590'; }, /api/],
    ['a 14-digit api', a => { a.api = '60812400590000'; }, /api/],
    ['letters in the api', a => { a.api = '60812400590A'; }, /api/],
    ['a number in place of a string', a => { a.api = 608124005900; }, /api/],
    ['a field the tool does not take', a => { a.depth_ft = 100; }, /unknown field/],
  ],
  overflowFields: [],
  uncited: true,
};
