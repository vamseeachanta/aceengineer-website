'use strict';

// Refused inputs for eia_weekly_series (read by tests/js/mcp-server.test.js).
module.exports = {
  badInputs: [
    ['missing feed', a => { delete a.feed; }, /feed: field required/],
    ['missing series', a => { delete a.series; }, /series: field required/],
    ['missing start_date', a => { delete a.start_date; }, /start_date: field required/],
    ['missing end_date', a => { delete a.end_date; }, /end_date: field required/],
    ['an unknown feed', a => { a.feed = 'coal_weekly'; }, /feed: must be one of/],
    ['an unknown series', a => { a.series = 'WCESTUS9'; }, /series: must be one of/],
    ['a series of the other feed', a => { a.feed = 'gas_storage_weekly'; }, /series: WCESTUS1 is not held for gas_storage_weekly/],
    ['a month instead of a day', a => { a.start_date = '2026-11'; }, /start_date: must match the pattern/],
    ['an end before the start', a => { a.end_date = '2026-11-13'; }, /end_date: end_date is before start_date/],
    ['an end after the weeks held', a => { a.end_date = '2026-12-31'; }, /end_date: end_date 2026-12-31 is outside the weeks held/],
    ['a field the tool does not take', a => { a.unit = 'm3'; }, /unknown field/],
  ],
  overflowFields: [],
  uncited: true,
};
