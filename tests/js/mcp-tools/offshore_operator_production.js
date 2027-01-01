'use strict';

// Refused inputs for offshore_operator_production (read by tests/js/mcp-server.test.js).
module.exports = {
  badInputs: [
    ['missing region', a => { delete a.region; }, /region: field required/],
    ['missing year', a => { delete a.year; }, /year: field required/],
    ['an unknown region', a => { a.region = 'North Sea'; }, /region: must be one of/],
    ['a year outside the table', a => { a.year = 2018; }, /year: 2018 is outside the table: US Gulf covers 2019 to 2025/],
    ['an operator not listed', a => { a.operator = 'Nobody Ltd'; }, /operator: Nobody Ltd is not a listed US Gulf operator in 2025/],
    ['a field the tool does not take', a => { a.all_regions = true; }, /unknown field/],
  ],
  overflowFields: [],
  uncited: true,
};
