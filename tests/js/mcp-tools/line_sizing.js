'use strict';

// Refused inputs and overflow fields for line_sizing (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['no flow', a => { delete a.flow_m3_s; }, /flow_m3_s: field required/],
    ['an unknown phase', a => { a.phase = 'steam'; }, /phase: must be one of/],
    ['liquid with no viscosity', a => { delete a.viscosity_pa_s; }, /viscosity_pa_s is required for liquid/],
    ['gas with no inlet pressure', a => { a.phase = 'gas'; }, /inlet_pressure_pa_abs is required for gas/],
    ['two-phase with no erosional constant', a => { a.phase = 'two_phase'; }, /erosional_c_us is required for two_phase/],
    ['a bare schedule string', a => { a.schedules = '40'; }, /schedules/],
    ['a size no candidate meets', a => { a.candidate_nps = [1, 2]; }, /no candidate meets supplied criteria/],
    ['a field the engine does not take', a => { a.pressure_design = {}; }, /unknown field/],
  ],
  overflowFields: ['flow_m3_s', 'length_m'],
};
