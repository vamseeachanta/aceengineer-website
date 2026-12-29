'use strict';

// Refused inputs for deckhand_status (read by tests/js/mcp-server.test.js).
module.exports = {
  // Lists work and cites no engineering source.
  uncited: true,
  badInputs: [
    ['a domain with no live tool', a => { a.domain = 'astrology'; }, /domain: no live tool in astrology/],
    ['a domain in capitals', a => { a.domain = 'Subsea'; }, /domain: must match the pattern/],
    ['a domain that is not text', a => { a.domain = 7; }, /domain: /],
    ['an unknown field', a => { a.stage = 'live'; }, /unknown field/],
  ],
};
