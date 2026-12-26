'use strict';

// Report entries for riser_travel (format in README.md).
module.exports = {
  labels: {
    riser_length_m: ['Riser length', 'L', 'm'],
    top_tension_n: ['Top effective tension', 'T_top', 'N'],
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
    static_stretch_m: ['Static stretch of the riser', '(T_top L - w L² / 2) / EA', 'm'],
    stretch_in_up_travel_m: ['Stretch counted in the up travel', '', 'm'],
    bottom_tension_n: ['Bottom tension', 'T_top - w L', 'N'],
    up_travel_m: ['Up travel demanded', '', 'm'],
    down_travel_m: ['Down travel demanded', '', 'm'],
    up_margin_m: ['Margin to the up stop', '', 'm'],
    down_margin_m: ['Margin to the down stop', '', 'm'],
    governing_direction: ['Governing direction'],
    verdict: ['Verdict'],
    up_parts_m: ['Parts of the up travel', '', 'm'],
    down_parts_m: ['Parts of the down travel', '', 'm'],
    set_down_m: ['Set-down at the peak offset', 'L - sqrt(L² - X²)', 'm'],
    heave_m: ['Heave single amplitude', '', 'm'],
    tide_m: ['Tide single amplitude', '', 'm'],
    stretch_m: ['Axial-force stretch of the section', 'δ', 'm'],
  },
  plot: ({ q }) => ({
    checked: i => `Travel at the tensioner of a ${q(i, 'riser_length_m')} riser at ${q(i, 'top_tension_n')} top tension, `
      + `offset ${q(i, 'steady_offset_m')} with ${q(i, 'dynamic_offset_m')} more in waves`,
    still: 'tensioner stiffness and recoil, the dynamic response of the riser, the phasing between heave, tide and offset, '
      + 'and riser bending',
    limit: [
      {
        name: 'Up travel demanded', value: (i, r) => r.up_travel_m, limitName: 'up travel available',
        limit: i => i.up_travel_available_m, unit: 'm',
      },
      {
        name: 'Down travel demanded', value: (i, r) => r.down_travel_m, limitName: 'down travel available',
        limit: i => i.down_travel_available_m, unit: 'm',
      },
    ],
    sweep: { input: 'heave_amplitude_m', span: [0.5, 1.5], y: 'down_travel_m' },
  }),
  answer: (i, r, n) => `The riser travels ${n(r.up_travel_m)} m up and ${n(r.down_travel_m)} m down, leaving `
    + `${n(r.up_margin_m)} m to the up stop and ${n(r.down_margin_m)} m to the down stop.`,
};
