'use strict';

// Property spec for riser_travel; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Invented risers whose top tension always carries the submerged weight, with room at both stops.
  cases: r => {
    const length = uniform(r, 200, 2500);
    const weight = uniform(r, 400, 2500);
    return {
      riser_length_m: length,
      top_tension_n: weight * length + uniform(r, 5e5, 5e6),
      weight_in_water_n_m: weight,
      axial_stiffness_n: uniform(r, 5e8, 5e9),
      steady_offset_m: uniform(r, 0, 0.04 * length),
      dynamic_offset_m: uniform(r, 0, 0.02 * length),
      heave_amplitude_m: uniform(r, 0, 8),
      tide_amplitude_m: uniform(r, 0, 3),
      draft_change_m: uniform(r, 0, 2),
      up_travel_available_m: uniform(r, 12, 25),
      down_travel_available_m: uniform(r, 12, 25),
      neutral_position_basis: pick(r, ['tensioned', 'untensioned']),
    };
  },
  // More offset, heave, tide or draft change never lowers the travel; more available travel never lowers a margin.
  dirs: {
    steady_offset_m: ['+set_down_total_m', '+down_travel_m', '-down_margin_m'],
    dynamic_offset_m: ['+set_down_total_m', '+down_travel_m'],
    heave_amplitude_m: ['+up_travel_m', '+down_travel_m', '-up_margin_m', '-down_margin_m'],
    tide_amplitude_m: ['+up_travel_m', '+down_travel_m'],
    draft_change_m: ['+up_travel_m', '+down_travel_m'],
    up_travel_available_m: ['+up_margin_m'],
    down_travel_available_m: ['+down_margin_m'],
    top_tension_n: ['+static_stretch_m', '+bottom_tension_n'],
    axial_stiffness_n: ['-static_stretch_m'],
  },
  // Heave, tide and draft change enter both totals metre for metre.
  scale: [{ by: { axial_stiffness_n: 2 }, expect: { static_stretch_m: 0.5 } }],
};
