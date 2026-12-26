'use strict';

// Refused inputs and overflow fields for interconnection_queue_screen (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['an agreement before its queue date', a => { a.queue_entries[0].agreement_date = '2019-01-01'; },
      /queue_entries\.0\.agreement_date: 2019-01-01 is before its queue_date 2020-01-01/],
    ['a status outside the three', a => { a.queue_entries[0].status = 'suspended'; }, /queue_entries\.0\.status: must be one of/],
    ['a date that is not on the calendar', a => { a.queue_entries[0].queue_date = '2021-02-30'; },
      /queue_entries\.0\.queue_date: must be a calendar date YYYY-MM-DD/],
    ['a date in another format', a => { a.retrieval_date = '26 Dec 2026'; }, /retrieval_date: must match the pattern/],
    ['a blank state', a => { a.state_or_county = ' '; }, /state_or_county: must be non-empty text/],
    ['a zero request', a => { a.mw_requested = 0; }, /mw_requested: must be greater than 0/],
    ['a negative record capacity', a => { a.queue_entries[0].mw = -5; }, /queue_entries\.0\.mw: must be at least 0/],
  ],
  overflowFields: ['mw_requested', 'headroom_mw'],
  // A queue screen: counts, a median and a difference over the caller's records, no code clause to cite.
  uncited: true,
};
