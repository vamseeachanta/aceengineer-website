'use strict';

// Refused inputs and overflow fields for riser_travel (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['no neutral position basis', a => { delete a.neutral_position_basis; }, /neutral_position_basis: field required/],
    ['an unknown neutral position basis', a => { a.neutral_position_basis = 'slack'; }, /neutral_position_basis/],
    ['no axial stiffness: riser data, never assumed', a => { delete a.axial_stiffness_n; }, /axial_stiffness_n: field required/],
    ['zero riser length', a => { a.riser_length_m = 0; }, /riser_length_m: must be greater than 0/],
    ['an offset beyond the riser length', a => { a.steady_offset_m = 900; a.dynamic_offset_m = 700; },
      /must be less than riser_length_m/],
    ['a top tension that does not carry the riser', a => { a.top_tension_n = 1.5e6; },
      /does not carry the riser's weight in water/],
    ['a negative heave amplitude', a => { a.heave_amplitude_m = -1; }, /heave_amplitude_m: must be at least 0/],
    ['heave in metres of double amplitude beyond the range', a => { a.heave_amplitude_m = 45; },
      /heave_amplitude_m: must be at most 30/],
    ['tension in kN read as N', a => { a.top_tension_n = 3e8; }, /top_tension_n: must be at most/],
    ['available travel as text', a => { a.up_travel_available_m = '7.5'; }, /up_travel_available_m: must be a number/],
    ['riser length above range', a => { a.riser_length_m = SENTINEL; }, /riser_length_m: must be at most 5,?000/],
    ['a tensioner stroke field is not offered', a => { a.stroke_m = 15; }, /unknown field/],
  ],
  overflowFields: ['top_tension_n', 'axial_stiffness_n'],
  // Pythagoras and Hooke's law: no code clause to cite, as digitalmodel riser_travel states ("first principles").
  uncited: true,
};
