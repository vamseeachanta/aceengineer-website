'use strict';

// Refused inputs and overflow fields for microgrid_load_step_screen (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['a nadir limit at the nominal frequency', a => { a.nadir_limit_hz = 60; }, /nadir_limit_hz: must be below nominal_frequency_hz \(60 Hz\)/],
    ['a 50 Hz nadir limit on a 50 Hz system', a => { a.nominal_frequency_hz = 50; a.nadir_limit_hz = 50.5; },
      /nadir_limit_hz: must be below nominal_frequency_hz \(50 Hz\)/],
    ['zero inertia', a => { a.inertia_constant_h_s = 0; }, /inertia_constant_h_s: must be greater than 0/],
    ['zero droop', a => { a.droop_pct = 0; }, /droop_pct: must be greater than 0/],
    ['a 55 Hz system', a => { a.nominal_frequency_hz = 55; }, /nominal_frequency_hz/],
    ['negative reserve', a => { a.spinning_reserve_mw = -1; }, /spinning_reserve_mw: must be at least 0/],
  ],
  overflowFields: ['step_load_mw', 'system_mva'],
  unitSlips: [
    [{ droop_pct: 0.05, rocof_limit_hz_per_s: 1 }, 'droop_pct', 'rocof_within_limit', 'droop as a fraction'],
  ],
  limitCases: [
    // The nadir limit set at the example's nadir divided by s: s above 1 puts the nadir below the limit.
    ['nadir limit', (s, tool) => ({ ...tool.example,
      nadir_limit_hz: 60 + tool.compute(tool.example).result.frequency_nadir_deviation_hz / s }), 'nadir_within_limit', true, false],
    // Initial RoCoF of the example is 0.6 Hz/s in magnitude.
    ['RoCoF limit', (s, tool) => ({ ...tool.example, rocof_limit_hz_per_s: 0.6 / s }), 'rocof_within_limit', true, false],
  ],
};
