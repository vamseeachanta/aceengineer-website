'use strict';

// Refused inputs and overflow fields for rainflow_cycle_count (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing history', a => { delete a.stress_history_mpa; }, /stress_history_mpa: field required/],
    ['one value', a => { a.stress_history_mpa = [3]; }, /stress_history_mpa/],
    ['a value that is not a number', a => { a.stress_history_mpa = [1, 'x', 2]; }, /stress_history_mpa/],
    ['a value above range', a => { a.stress_history_mpa = [1, SENTINEL]; }, /stress_history_mpa/],
    ['zero bin width', a => { a.bin_width_mpa = 0; }, /bin_width_mpa: must be greater than 0/],
    ['no reversal', a => { a.stress_history_mpa = [2, 2]; }, /stress_history_mpa has no reversal/],
    ['too many bins', a => { a.bin_width_mpa = 0.001; }, /bin_width_mpa gives \d+ bins/],
    ['a field the tool does not take', a => { a.sn_curve = 'D'; }, /unknown field/],
  ],
  overflowFields: ['bin_width_mpa'],
  // Rainflow counting applies no code clause or limit; the ASTM E1049 worked history is its check (references).
  uncited: true,
};
