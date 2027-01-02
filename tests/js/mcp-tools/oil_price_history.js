'use strict';

// Refused inputs for oil_price_history (read by tests/js/mcp-server.test.js).
module.exports = {
  badInputs: [
    ['missing series', a => { delete a.series; }, /series: field required/],
    ['missing start', a => { delete a.start; }, /start: field required/],
    ['missing end', a => { delete a.end; }, /end: field required/],
    ['an unknown series', a => { a.series = 'brent_spot'; }, /series: must be one of/],
    ['month 13', a => { a.start = '2020-13'; }, /start: must match the pattern/],
    ['a day in the date', a => { a.end = '2020-12-31'; }, /end: /],
    ['an unknown frequency', a => { a.frequency = 'weekly'; }, /frequency: must be one of/],
    ['an end before the start', a => { a.end = '1973-12'; }, /end: 1973-12 is before start/],
    ['a start before the file', a => { a.start = '1973-12'; }, /start: 1973-12 is outside the file/],
    ['a field the tool does not take', a => { a.currency = 'EUR'; }, /unknown field/],
  ],
  overflowFields: [],
  uncited: true,
};
