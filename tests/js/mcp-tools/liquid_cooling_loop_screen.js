'use strict';

// Refused inputs and overflow fields for liquid_cooling_loop_screen (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['a mean temperature above the NIST rows', a => { a.supply_temp_c = 58; }, /15 to 60 degC/],
    ['a stated coolant (glycol properties are not established)', a => { a.coolant = 'pg25'; }, /unknown field/],
    ['a branch with no K', a => { delete a.branches[0].k_factor; }, /k_factor/],
    ['a pump curve that rises with flow', a => { a.pump_curve = [[0, 100], [50, 120]]; }, /must not rise with flow/],
    ['the rack count is not an input', a => { a.racks = 4; }, /unknown field/],
  ],
  overflowFields: ['it_load_kw', 'target_dt_c'],
};
