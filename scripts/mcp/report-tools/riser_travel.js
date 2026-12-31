'use strict';

// Report entries for riser_travel (format in README.md here).
module.exports = {
  labels: {
    tension_kn: ['Effective tension', 'T', 'kN'],
    weight_kn_m: ['Riser weight in water', 'w', 'kN/m'],
    riser_ea_kn: ['Riser axial stiffness', 'EA', 'kN'],
    offset_mean_m: ['Steady platform offset', 'X_s', 'm'],
    offset_dyn_m: ['Dynamic platform offset', 'X_d', 'm'],
    heave_m: ['Heave amplitude', 'z_a', 'm'],
    tide_m: ['Tide amplitude', 'η_t', 'm'],
    draft_change_m: ['Draft change amplitude', 'ΔT', 'm'],
    up_stroke_m: ['Up-travel available', 'S_up', 'm'],
    down_stroke_m: ['Down-travel available', 'S_down', 'm'],
    neutral: ['Neutral tensioner position basis'],
    set_down_steady_m: ['Set-down at the steady offset', 'δ_s', 'm'],
    set_down_total_m: ['Set-down at the total offset', 'δ', 'm'],
    'riser_travel.stretch_m': ['Static stretch', 'Δ', 'm'],
    stretch_in_up_travel_m: ['Stretch taken as up-travel', 'Δ_up', 'm'],
    bottom_tension_kn: ['Bottom tension', 'T_bot', 'kN'],
    down_set_down_m: ['Down-travel: set-down', '—', 'm'],
    down_heave_m: ['Down-travel: heave', '—', 'm'],
    down_tide_m: ['Down-travel: tide', '—', 'm'],
    down_draft_m: ['Down-travel: draft change', '—', 'm'],
    up_heave_m: ['Up-travel: heave', '—', 'm'],
    up_tide_m: ['Up-travel: tide', '—', 'm'],
    up_draft_m: ['Up-travel: draft change', '—', 'm'],
    up_stretch_m: ['Up-travel: stretch', '—', 'm'],
    down_travel_m: ['Down-travel demand', 'D_down', 'm'],
    up_travel_m: ['Up-travel demand', 'D_up', 'm'],
    up_margin_m: ['Margin to the up stop', 'M_up', 'm'],
    down_margin_m: ['Margin to the down stop', 'M_down', 'm'],
    'riser_travel.summary': ['Travel at the stops'],
  },
  plot: ({ q }) => ({
    checked: i => `Riser travel at the tensioner for a ${q(i, 'length_m')} riser at ${q(i, 'tension_kn')} top tension`,
    still: 'the platform offsets from a mooring analysis, the heave from a motion analysis, and the tensioner stroke of the rig',
    limit: {
      rows: [
        { name: 'Down-travel demand', value: (i, r) => r.down_travel_m, limitName: 'down-travel available', limit: i => i.down_stroke_m, unit: 'm' },
        { name: 'Up-travel demand', value: (i, r) => r.up_travel_m, limitName: 'up-travel available', limit: i => i.up_stroke_m, unit: 'm' },
      ],
    },
    sweep: { input: 'offset_mean_m', span: [0.5, 1.5], y: 'down_travel_m', line: { key: 'down_stroke_m' } },
  }),
  // The governing direction is the one with the larger demand-to-available ratio.
  answer: (i, r, n) => {
    if (r.pass_fail === 'CHECK_UNITS') return 'The verdict is withheld. Check the input units.';
    const utilisation = (demand, stroke) => demand === 0 ? 0 : demand / stroke;
    const down = utilisation(r.down_travel_m, i.down_stroke_m);
    const up = utilisation(r.up_travel_m, i.up_stroke_m);
    const [name, demand, available, ratio] = down >= up
      ? ['down-travel demand', r.down_travel_m, i.down_stroke_m, down]
      : ['up-travel demand', r.up_travel_m, i.up_stroke_m, up];
    const verb = r.pass_fail === 'PASS' ? 'is within' : 'exceeds';
    const comparison = available === 0 ? 'no ratio at zero stroke' : `ratio ${n(ratio)}`;
    return `The ${n(demand, available)} m ${name} ${verb} the ${n(available, demand)} m available (${comparison}).`;
  },
};
