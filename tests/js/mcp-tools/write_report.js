'use strict';

// Refused inputs for write_report (read by tests/js/mcp-server.test.js).
module.exports = {
  // Writes out the references of the step results and cites no source of its own.
  uncited: true,
  badInputs: [
    ['no results', a => { a.results = []; }, /results: must have at least 1 items/],
    ['more than eight results', a => { a.results = Array(9).fill(a.results[0]); }, /results: must have at most 8 items/],
    ['a result without its input_hash', a => { delete a.results[0].input_hash; }, /results\.0\.input_hash: field required/],
    ['an edited input', a => { a.results[0].inputs.remote_stress_mpa = 50; }, /results\.0: input_hash does not match/],
    ['an edited result', a => { a.results[0].result.kt = 2; }, /results\.0: the review digest does not match/],
    ['a write_report result as a step', a => { a.results[0].tool = 'write_report'; }, /results\.0: a write_report result cannot be a step/],
    ['a title over 120 characters', a => { a.title = 'x'.repeat(121); }, /title: /],
    ['an unknown field', a => { a.reviewer = 'A. Person'; }, /unknown field/],
  ],
};
