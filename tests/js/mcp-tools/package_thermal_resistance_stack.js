'use strict';

// Refused inputs and overflow fields for package_thermal_resistance_stack (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['both sink forms', a => { a.sink_h_w_m2k = 500; a.sink_area_mm2 = 100; },
      /sink_rth_k_w: give either sink_rth_k_w or sink_h_w_m2k with sink_area_mm2, not both/],
    ['no sink', a => { delete a.sink_rth_k_w; }, /sink_rth_k_w: give sink_rth_k_w, or sink_h_w_m2k with sink_area_mm2/],
    ['junction side after case side', a => { a.layer_stack[0].segment = 'case_to_sink'; },
      /layer_stack\.1: junction_to_case layers must come before case_to_sink layers/],
    ['a zero thickness', a => { a.layer_stack[0].thickness_mm = 0; }, /layer_stack\.0\.thickness_mm: must be greater than 0/],
    ['an unknown segment', a => { a.layer_stack[0].segment = 'lid'; }, /layer_stack\.0\.segment/],
    ['no layers', a => { a.layer_stack = []; }, /layer_stack: must have at least 1 items/],
  ],
  overflowFields: ['die_power_w', 'ambient_temp_c'],
};
