'use strict';

// Refused inputs for offshore_incident_statistics (read by tests/js/mcp-server.test.js).
module.exports = {
  badInputs: [
    ['missing region', a => { delete a.region; }, /region: field required/],
    ['missing category', a => { delete a.category; }, /category: field required/],
    ['missing start year', a => { delete a.start_year; }, /start_year: field required/],
    ['an unknown region', a => { a.region = 'norway'; }, /region: must be one of/],
    ['an unknown category', a => { a.category = 'near_misses'; }, /category: must be one of/],
    ['a UK category for the US', a => { a.category = 'injuries_fatal'; }, /category: injuries_fatal is not a us_ocs category/],
    ['an end before the start', a => { a.end_year = 2017; }, /end_year: 2017 is before start_year 2018/],
    ['a start before the table', a => { a.start_year = 2006; }, /start_year: 2006 is outside the table: us_ocs lifting covers 2007 to 2025/],
    ['an end after the table', a => { a.end_year = 2026; }, /end_year: 2026 is outside the table/],
    ['a field the tool does not take', a => { a.rate = true; }, /unknown field/],
  ],
  overflowFields: [],
  uncited: true,
};
