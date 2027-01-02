'use strict';

// Refused inputs for bsee_decommissioning_estimate (read by tests/js/mcp-server.test.js). The example is lease G02638.
module.exports = {
  badInputs: [
    ['neither lease nor field', a => { delete a.lease; }, /lease: give either lease or field/],
    ['both lease and field', a => { a.field = 'MC194'; }, /give either lease or field, not both/],
    ['a lease in words', a => { a.lease = 'Mars'; }, /lease: must match the pattern/],
    ['a number in place of a string', a => { a.lease = 2638; }, /lease: must be string/],
    ['an asset class not in the list', a => { a.asset_class = 'subsea'; }, /asset_class: must be one of/],
    ['a percentile not in the list', a => { a.percentile = 'P10'; }, /percentile: must be one of/],
    ['a lease not in the deepwater table', a => { a.lease = 'G99999'; }, /G99999 is not in the BSEE deepwater table/],
    ['a field the tool does not take', a => { a.year = 2020; }, /unknown field/],
  ],
  overflowFields: [],
  uncited: true,
};
