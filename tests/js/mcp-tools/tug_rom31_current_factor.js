'use strict';

// Refused inputs and overflow fields for tug_rom31_current_factor (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['water shallower than the draft', a => { a.water_depth_m = 4; }, /water_depth_m: must not be less than draft_m/],
    ['a zero draft', a => { a.draft_m = 0; }, /draft_m: must be greater than 0/],
    ['no water depth', a => { delete a.water_depth_m; }, /water_depth_m: field required/],
    ['depth as text', a => { a.water_depth_m = 'about 9'; }, /water_depth_m: must be a number/],
    ['C_CT is an output, not an input', a => { a.c_ct = 1; }, /unknown field/],
  ],
  overflowFields: ['water_depth_m'],
};
