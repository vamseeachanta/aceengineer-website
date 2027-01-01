'use strict';

// Report entries for lazy_wave_riser_shape (format in README.md).
module.exports = {
  labels: {
    hangoff_angle_deg: ['Hang-off angle from vertical', 'q', '°'],
    hangoff_to_seabed_m: ['Hang-off to seabed', 'D', 'm'],
    sag_bend_above_seabed_m: ['Sag bend above seabed', 'z_sag', 'm'],
    hog_bend_above_seabed_m: ['Hog bend above seabed', 'z_hog', 'm'],
    bare_weight_n_m: ['Submerged weight, bare', 'w', 'N/m'],
    buoyed_net_uplift_n_m: ['Net uplift, buoyed', '|w_b|', 'N/m'],
    sag_bend_radius_m: ['Sag bend radius', 'a', 'm'],
    hog_bend_radius_m: ['Hog bend radius', 'a_b', 'm'],
    hangoff_to_buoyancy_arc_m: ['Hang-off to buoyancy start, arc', 'S_pre', 'm'],
    hangoff_to_buoyancy_horizontal_m: ['Hang-off to buoyancy start, horizontal', 'X_pre', 'm'],
    buoyed_length_m: ['Buoyed length', 'S_b', 'm'],
    buoyed_horizontal_m: ['Buoyed length, horizontal', 'X_b', 'm'],
    touchdown_arc_m: ['Buoyancy to touchdown, arc', 'S_td', 'm'],
    touchdown_horizontal_m: ['Buoyancy to touchdown, horizontal', 'X_td', 'm'],
    total_arc_length_m: ['Hang-off to touchdown, arc', 'S', 'm'],
    total_horizontal_distance_m: ['Hang-off to touchdown, horizontal', 'X', 'm'],
    horizontal_force_n: ['Horizontal force', 'H', 'N'],
    vertical_force_n: ['Vertical force at hang-off', 'V', 'N'],
    top_tension_n: ['Top effective tension', 'T_top', 'N'],
    vertical_closure_error_m: ['Water-depth closure residual', 'e_z', 'm'],
    vertical_distance_m: ['Segment vertical span', 'd_i', 'm'],
    bend_radius_m: ['Segment bend radius', 'a_i', 'm'],
    weight_n_m: ['Segment weight', 'w_i', 'N/m'],
  },
  plot: () => ({
    checked: i => `Static lazy-wave shape over ${i.hangoff_to_seabed_m} m`,
    still: 'dynamic tension, vessel offset, current and bending stiffness near touchdown and the buoyancy ends',
    limit: { none: 'No limit is an input: the tool returns a shape and a tension, not a verdict.' },
    sweep: { input: 'hangoff_to_seabed_m', span: [0.8, 1.2], y: 'top_tension_n' },
  }),
  answer: (i, r, n) => `The static top tension is ${n(r.top_tension_n)} N, with a sag bend radius of ${n(r.sag_bend_radius_m)} m `
    + `and a hog bend radius of ${n(r.hog_bend_radius_m)} m over ${n(r.total_arc_length_m)} m of riser.`,
};
