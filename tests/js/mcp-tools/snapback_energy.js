'use strict';

// Refused inputs and overflow fields for snapback_energy (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing elongation', a => { delete a.elongation_at_break_percent; }, /elongation_at_break_percent: field required/],
    ['missing breaking load', a => { delete a.line_mbl_t; }, /line_mbl_t: field required/],
    ['load in kN', a => { a.line_load_kn = 980; }, /unknown field/],
    ['load above breaking load', a => { a.line_load_t = 210; }, /line_load_t must be at most line_mbl_t/],
    ['no load', a => { a.line_load_t = 0; }, /line_load_t: must be at least 0\.001/],
    ['length above range', a => { a.line_length_m = SENTINEL * 10; }, /line_length_m: must be at most 5000/],
    ['zero elongation', a => { a.elongation_at_break_percent = 0; }, /elongation_at_break_percent: must be at least 0\.1/],
    ['text load', a => { a.line_load_t = 'about 100'; }, /line_load_t: must be a number/],
  ],
  overflowFields: ['line_length_m'],
};
