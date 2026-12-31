'use strict';

// Refused inputs and overflow fields for riser_travel (read by tests/js/mcp-server.test.js),
// with its limit and unit-slip rows.
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing up stroke', a => { delete a.up_stroke_m; }, /up_stroke_m: field required/],
    ['tension in newtons field', a => { a.tension_n = 4e6; }, /unknown field/],
    ['tension in newtons above range', a => { a.tension_kn = 4e6; }, /tension_kn: must be at most 50000/],
    ['length in feet above range', a => { a.length_m = SENTINEL; }, /length_m: must be at most 5000/],
    ['negative heave', a => { a.heave_m = -1; }, /heave_m: must be at least 0/],
    ['unknown neutral basis', a => { a.neutral = 'midstroke'; }, /neutral: must be one of/],
    ['text tension', a => { a.tension_kn = '4000'; }, /tension_kn: must be a number/],
    ['tension below riser weight', a => { a.tension_kn = 2000; }, /tension_kn must exceed the riser weight in water/],
    ['zero bottom tension', a => { a.tension_kn = 2743.2; }, /tension_kn must exceed the riser weight in water/],
    ['offset at the riser length', a => { a.offset_mean_m = 400; a.offset_dyn_m = 100; a.length_m = 500; }, /offset_mean_m \+ offset_dyn_m must be less than length_m/],
  ],
  overflowFields: ['riser_ea_kn', 'draft_change_m'],
  // Rows for tests/js/mcp-limits.test.js. Example riser: down-travel 5.28743053873292 m,
  // up-travel 3 m; the stroke shrinks as s grows.
  limitCases: [
    ['down stop', (s, tool) => ({ ...tool.example, down_stroke_m: 5.28743053873292 / s }), 'pass_fail', 'PASS', 'FAIL'],
    ['up stop', (s, tool) => ({ ...tool.example, up_stroke_m: 3 / s }), 'pass_fail', 'PASS', 'FAIL'],
  ],
  // Rows for tests/js/mcp-unit-check.test.js.
  unitSlips: [
    [{ riser_ea_kn: 8000 }, 'riser_ea_kn', 'pass_fail', 'EA in MN'],
  ],
};
