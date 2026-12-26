'use strict';

// Refused inputs and overflow fields for fault_current_point_to_point (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['a primary voltage without the utility current', a => { delete a.primary_short_circuit_a; },
      /give both primary_volts_ll and primary_short_circuit_a, or neither/],
    ['a %R without a %X', a => { a.transformer_percent_r = 1; },
      /give both transformer_percent_r and transformer_percent_x, or neither/],
    ['an impedance above 100 %', a => { a.transformer_percent_z = 120; }, /transformer_percent_z: must be at most 100/],
    ['a zero transformer rating', a => { a.transformer_kva = 0; }, /transformer_kva: must be at least 1/],
    ['no secondary voltage', a => { delete a.secondary_volts_ll; }, /secondary_volts_ll/],
  ],
  overflowFields: ['transformer_kva', 'primary_short_circuit_a'],
};
