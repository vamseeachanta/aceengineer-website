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
    ['carbon as text', a => { a.c_pct = '0.15'; }, /c_pct: must be a number/],
    ['an element not in any formula', a => { a.al_pct = 0.03; }, /unknown field/],
  ],
  overflowFields: ['thickness_mm', 'c_pct'],
};
