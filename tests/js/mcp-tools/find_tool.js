'use strict';

// Refused inputs for find_tool (read by tests/js/mcp-server.test.js).
module.exports = {
  // Ranks catalogue entries and cites no engineering source.
  uncited: true,
  badInputs: [
    ['a job with no word', a => { a.job = ' ?! '; }, /job: give at least one word/],
    ['a job that is not text', a => { a.job = 7; }, /job: /],
    ['a job over 500 characters', a => { a.job = 'pipe '.repeat(101); }, /job: must have at most 500 characters/],
    ['no job', a => { delete a.job; }, /job/],
    ['an unknown field', a => { a.domain = 'subsea'; }, /unknown field/],
  ],
};
