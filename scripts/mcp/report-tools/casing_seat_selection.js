'use strict';

// Report entries for casing_seat_selection (format in README.md).
module.exports = {
  labels: {
    depths_ft: ['Profile knot depths, TVD', 'D', 'ft'],
    pore_ppg: ['Pore pressure EMW at each knot', 'PP', 'ppg'],
    fracture_ppg: ['Fracture EMW at each knot', 'FG', 'ppg'],
    td_ft: ['Total depth, TVD', 'TD', 'ft'],
    seat_depths_ft: ['Selected seat depths, deepest first', 'D_seat', 'ft'],
    section_count: ['Sections, including the one to the profile top'],
    casing_sections: ['Casing sections, deepest first'],
    shoe_tvd_ft: ['Shoe or upper boundary, TVD', 'D_shoe', 'ft'],
    bottom_ft: ['Section bottom, TVD', 'D_bottom', 'ft'],
    required_fracture_ppg: ['Required fracture EMW at the shoe', 'FG_req', 'ppg'],
    fracture_at_shoe_ppg: ['Fracture EMW at the shoe', 'FG_shoe', 'ppg'],
    criterion: ['Criterion'],
  },
  plot: () => ({
    checked: () => 'Bottom-up casing seats of a vertical well from the pore and fracture EMW profiles',
    still: 'the kick volume of each seat (casing_kick_tolerance), riser margin, deviation, casing strength and other setting-depth criteria',
    limit: { none: 'No limit is an input: each seat is placed where the fracture EMW reaches MW + kick margin.' },
    sweep: { none: 'The profile is a list of knots, so no single input is swept.' },
  }),
  answer: (i, r, n) => (r.seat_depths_ft.length
    ? `Seats at ${r.seat_depths_ft.map(d => `${n(d)} ft`).join(', ')} (deepest first); the deepest section carries `
      + `${n(r.casing_sections[0].mud_weight_ppg)} ppg mud with a ${n(r.casing_sections[0].shoe_margin_psi)} psi shoe margin.`
    : 'No seat below the profile top: the fracture EMW holds MW + kick margin from TD to the first knot.'),
};
