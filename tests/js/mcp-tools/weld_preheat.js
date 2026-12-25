'use strict';

// Refused inputs and overflow fields for weld_preheat (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['no silicon: no element defaults to zero', a => { delete a.si_pct; }, /si_pct: field required/],
    ['a negative carbon content', a => { a.c_pct = -0.1; }, /c_pct: must be at least 0/],
    ['manganese at 100 %', a => { a.mn_pct = 100; }, /mn_pct: must be less than 100/],
    ['a zero heat input', a => { a.heat_input_kj_per_mm = 0; }, /heat_input_kj_per_mm: must be greater than 0/],
    ['heat input in J/mm', a => { a.heat_input_kj_per_mm = 1500; }, /heat_input_kj_per_mm: must be at most 20/],
    ['thickness above range', a => { a.plate_thickness_mm = SENTINEL; }, /plate_thickness_mm: must be at most 500/],
    ['hydrogen as text', a => { a.diffusible_hydrogen_ml_per_100g = '5'; }, /diffusible_hydrogen_ml_per_100g: must be a number/],
    ['a method that is not held', a => { a.method = 'aws-d1.1-annex-h'; }, /method/],
    ['a hydrogen scale letter field is not offered', a => { a.hydrogen_scale = 'C'; }, /unknown field/],
  ],
  overflowFields: [],
};
