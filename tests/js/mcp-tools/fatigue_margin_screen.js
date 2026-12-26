'use strict';

// Refused inputs and overflow fields for fatigue_margin_screen (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['missing Sut', a => { delete a.ultimate_strength_mpa; }, /ultimate_strength_mpa: field required/],
    ['zero stress amplitude', a => { a.stress_amplitude_mpa = 0; }, /stress_amplitude_mpa: must be greater than 0/],
    ['Kt below 1', a => { a.kt = 0.9; }, /kt: must be at least 1/],
    ['a Marin factor above 1', a => { a.surface_and_size_factors.ka = 1.2; }, /surface_and_size_factors\.ka: must be at most 1/],
    ['an unknown Marin factor', a => { a.surface_and_size_factors.kg = 0.9; }, /surface_and_size_factors/],
    ['Sy above Sut', a => { a.yield_strength_mpa = 500; }, /yield_strength_mpa: must not exceed ultimate_strength_mpa/],
    ['Se at or above f x Sut', a => { a.endurance_limit_mpa = 600; }, /corrected endurance limit must be below f x Sut/],
    ['mean stress at Sut', a => { a.mean_stress_mpa = 450; }, /static failure, not a fatigue case/],
    ['notch sensitivity above 1', a => { a.notch_sensitivity = 1.5; }, /notch_sensitivity: must be at most 1/],
  ],
  overflowFields: ['stress_amplitude_mpa', 'cycles'],
};
