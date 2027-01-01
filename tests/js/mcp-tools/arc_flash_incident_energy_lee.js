'use strict';

// Refused inputs and overflow fields for arc_flash_incident_energy_lee (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['a zero voltage', a => { a.system_voltage_kv = 0; }, /system_voltage_kv: must be at least 0.001/],
    ['a clearing time above 10 s', a => { a.clearing_time_s = 12; }, /clearing_time_s: must be at most 10/],
    ['no working distance', a => { delete a.working_distance_mm; }, /working_distance_mm/],
    ['a PPE category is not an input', a => { a.ppe_category = 2; }, /unknown field/],
    ['text fault current', a => { a.bolted_fault_current_ka = 'about 20'; }, /bolted_fault_current_ka: must be a number/],
  ],
  overflowFields: ['bolted_fault_current_ka'],
};
