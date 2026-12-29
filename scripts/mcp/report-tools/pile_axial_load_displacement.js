'use strict';

// Report entries for pile_axial_load_displacement (format in README.md).
module.exports = {
  labels: {
    ea_kn: ['Pile axial stiffness', 'EA', 'kN'],
    diameter_m: ['Cylinder diameter', 'D', 'm'],
    tip_area_m2: ['End-bearing area', 'A', 'm²'],
    end_bearing_kpa: ['Unit end bearing', 'q', 'kPa'],
    layers: ['Soil layers from the mudline', '—', '—'],
    thickness_m: ['Layer thickness', 'h', 'm'],
    soil_type: ['Soil type', '—', '—'],
    tmax_kpa: ['Peak unit shaft friction', 't_max', 'kPa'],
    residual_ratio: ['Clay residual friction ratio', 't_res/t_max', '—'],
    free_length_m: ['Free length above the mudline', 'L_f', 'm'],
    head_load_kn: ['Head load', 'P', 'kN'],
    peak_head_load_kn: ['Peak traced head load', 'P_peak', 'kN'],
    element_count: ['Pile elements', 'n', '—'],
    points: ['Load-displacement points', '—', '—'],
    at_head_load: ['Response at the head load', '—', '—'],
    status: ['Status', '—', '—'],
    tip_displacement_m: ['Tip displacement', 'z_tip', 'm'],
    mudline_displacement_m: ['Mudline displacement', 'z_ml', 'm'],
    head_displacement_m: ['Head displacement', 'z_head', 'm'],
    tip_kn: ['Tip resistance', 'Q', 'kN'],
    shaft_kn: ['Mobilised shaft friction', 'S', 'kN'],
  },
  plot: ({ q }) => ({
    checked: i => `Axial load-displacement of a ${q(i, 'diameter_m')} pile with EA ${q(i, 'ea_kn')}`,
    still: 'the peak shaft friction and end bearing of each layer, cyclic degradation, set-up and group effects, and the settlement limit',
    limit: { none: 'No settlement limit is an input: the tool traces the curve and reads the head displacement at a load.' },
    sweep: { input: 'end_bearing_kpa', span: [0.8, 1.2], y: 'peak_head_load_kn' },
  }),
  answer: (i, r, n) => (r.at_head_load && r.at_head_load.status === 'established'
    ? `The head settles ${n(r.at_head_load.head_displacement_m)} m under ${n(i.head_load_kn)} kN; the peak traced head load is ${n(r.peak_head_load_kn)} kN.`
    : `The peak traced head load is ${n(r.peak_head_load_kn)} kN.`),
};
