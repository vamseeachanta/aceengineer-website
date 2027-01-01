'use strict';

// Refused inputs and overflow fields for weld_preheat (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['no carbon: no element defaults to zero', a => { delete a.c_pct; }, /c_pct: field required/],
    ['no silicon', a => { delete a.si_pct; }, /si_pct: field required/],
    ['no hydrogen level', a => { delete a.hd_ml_100g; }, /hd_ml_100g: field required/],
    ['a negative element', a => { a.mn_pct = -0.1; }, /mn_pct: must be at least 0/],
    ['an element as a percentage above range', a => { a.cr_pct = SENTINEL; }, /cr_pct: must be at most 30/],
    ['zero thickness', a => { a.thickness_mm = 0; }, /thickness_mm: must be greater than 0/],
    ['thickness in micrometres', a => { a.thickness_mm = 30000; }, /thickness_mm: must be at most 500/],
    ['heat input in J/mm', a => { a.heat_input_kj_mm = 1500; }, /heat_input_kj_mm: must be at most 20/],
    ['a method not held', a => { a.preheat_method = 'aws-d1.1-annex-h'; }, /preheat_method: must be one of/],
    ['carbon as text', a => { a.c_pct = 'about 0.15'; }, /c_pct: must be a number/],
    // Accepted domain of every input: a JSON number inside its schema bounds. JSON has no NaN, infinity, complex,
    // date or NumPy type: they arrive as null, text or an object and are refused by the schema check (validate.js).
    ['boron as a boolean', a => { a.b_pct = true; }, /b_pct: must be a number/],
    ['boron as null (NaN in JSON)', a => { a.b_pct = null; }, /b_pct: must not be null/],
    ['carbon as null (NaN in JSON)', a => { a.c_pct = null; }, /c_pct: must not be null/],
    ['thickness as a date', a => { a.thickness_mm = '2026-12-26'; }, /thickness_mm: must be a number/],
    ['hydrogen as a time of day', a => { a.hd_ml_100g = '12:30:00'; }, /hd_ml_100g: must be a number/],
    ['heat input as complex text', a => { a.heat_input_kj_mm = '1.5+0j'; }, /heat_input_kj_mm: must be a number/],
    ['titanium as an object', a => { a.ti_pct = { value: 0.01 }; }, /ti_pct: must be a number/],
    ['boron as a list', a => { a.b_pct = [0.002]; }, /b_pct: must be a number/],
    ['boron above the schema maximum', a => { a.b_pct = 31; }, /b_pct: must be at most 30/],
    ['an element not in any formula', a => { a.al_pct = 0.03; }, /unknown field/],
  ],
  overflowFields: ['thickness_mm', 'c_pct'],
};
