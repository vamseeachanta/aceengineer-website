'use strict';

// Refused inputs and overflow fields for riser_travel (read by tests/js/mcp-server.test.js).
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
    ['offset at the riser length', a => { a.offset_mean_m = 400; a.offset_dyn_m = 100; a.length_m = 500; }, /offset_mean_m \+ offset_dyn_m must be less than length_m/],
  ],
  overflowFields: [],
};
