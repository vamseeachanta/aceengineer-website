'use strict';

// Report entries for riser_travel (format in README.md).
module.exports = {
  labels: {
    riser_length_m: ['Riser length', 'L', 'm'],
    top_tension_n: ['Effective top tension', 'T_top', 'N'],
    weight_in_water_n_m: ['Weight in water', 'w', 'N/m'],
    axial_stiffness_n: ['Axial stiffness', 'EA', 'N'],
    steady_offset_m: ['Steady platform offset', 'X_steady', 'm'],
    dynamic_offset_m: ['Dynamic platform offset', 'X_dynamic', 'm'],
    heave_amplitude_m: ['Heave single amplitude', '', 'm'],
    tide_amplitude_m: ['Tide single amplitude', '', 'm'],
    draft_change_m: ['Draft change', '', 'm'],
    up_travel_available_m: ['Up travel available', '', 'm'],
    down_travel_available_m: ['Down travel available', '', 'm'],
    neutral_position_basis: ['Neutral position basis'],
    set_down_steady_m: ['Set-down at the steady offset', 'L - sqrt(L² - X_steady²)', 'm'],
    set_down_total_m: ['Set-down at the peak offset', 'L - sqrt(L² - X²)', 'm'],
    stretch_m: ['Static stretch', '(T_top L - w L² / 2) / EA', 'm'],
    stretch_in_up_travel_m: ['Stretch counted in the up travel', '', 'm'],
    bottom_tension_n: ['Bottom tension', 'T_top - w L', 'N'],
    up_travel_m: ['Up travel demanded', '', 'm'],
    down_travel_m: ['Down travel demanded', '', 'm'],
    up_margin_m: ['Margin to the up stop', '', 'm'],
    down_margin_m: ['Margin to the down stop', '', 'm'],
    governing_direction: ['Governing direction'],
    verdict: ['Verdict'],
  },
};
