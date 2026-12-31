'use strict';

// Refused inputs and overflow fields for water_injection_power (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing flow', a => { delete a.flow_m3_h; }, /flow_m3_h: field required/],
    ['negative flow', a => { a.flow_m3_h = -1; }, /flow_m3_h: must be greater than 0/],
    ['zero pressure rise', a => { a.pressure_rise_bar = 0; }, /pressure_rise_bar: must be greater than 0/],
    ['missing efficiency', a => { delete a.pump_efficiency; }, /pump_efficiency: field required/],
    ['zero efficiency', a => { a.pump_efficiency = 0; }, /pump_efficiency: must be greater than 0/],
    ['efficiency above one', a => { a.pump_efficiency = 1.2; }, /pump_efficiency: must be at most 1/],
    ['flow above range', a => { a.flow_m3_h = SENTINEL; }, /flow_m3_h: must be at most 50000/],
    ['a field the tool does not take', a => { a.motor_efficiency = 0.95; }, /unknown field/],
  ],
  overflowFields: ['flow_m3_h', 'pressure_rise_bar'],
  // No code clause is applied: pressure work and pump efficiency, named in references.
  uncited: true,
};
