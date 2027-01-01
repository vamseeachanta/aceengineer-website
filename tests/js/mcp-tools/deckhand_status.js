'use strict';

// Refused inputs for deckhand_status (read by tests/js/mcp-server.test.js).
module.exports = {
  // Lists work and cites no engineering source.
  uncited: true,
  badInputs: [
    ['a domain with no live tool', a => { a.domain = 'astrology'; }, /domain: no live tool in astrology/],
    ['a domain in capitals', a => { a.domain = 'Subsea'; }, /domain: must match the pattern/],
    ['a domain that is not text', a => { a.domain = 7; }, /domain: /],
    // Accepted domain: absent, or text of 2 to 40 lower-case letters or underscores that names a live domain.
    // The schema check refuses every other kind of value (JSON has no NaN, timedelta, datetime or complex: NaN arrives as null).
    ['a domain that is a boolean', a => { a.domain = true; }, /domain: must be a string, received true/],
    ['a domain that is null (NaN in JSON)', a => { a.domain = null; }, /domain: must not be null/],
    ['a domain that is a list', a => { a.domain = ['tug']; }, /domain: must be a string, received a list/],
    ['a domain that is an object', a => { a.domain = { name: 'tug' }; }, /domain: must be a string, received an object/],
    ['a domain with a space', a => { a.domain = 'tug '; }, /domain: must match the pattern/],
    ['a domain that is a date', a => { a.domain = '2026-12-25T13:04Z'; }, /domain: must match the pattern/],
    ['an unknown field', a => { a.stage = 'live'; }, /unknown field/],
  ],
};
