'use strict';

// Report entries for cement_volumes (format in README.md).
module.exports = {
  labels: {
    hole_in: ['Hole diameter', 'D_h', 'in'],
    casing_od_in: ['Casing outside diameter', 'D_od', 'in'],
    casing_id_in: ['Casing inside diameter', 'D_id', 'in'],
    shoe_ft: ['Shoe depth', 'MD_shoe', 'ft'],
    collar_ft: ['Float collar depth', 'MD_fc', 'ft'],
    excess: ['Annular excess', 'x', '-'],
    toc_ft: ['Target top of cement', 'MD_toc', 'ft'],
    spacer_ft: ['Spacer length in the annulus', 'L_sp', 'ft'],
    slurry_bbl: ['Slurry volume to place', 'V_s', 'bbl'],
    nominal_annular_slurry_bbl: ['Annular slurry, nominal hole', 'V_ann', 'bbl'],
    annular_excess_bbl: ['Annular excess slurry', 'V_x', 'bbl'],
    shoe_track_bbl: ['Shoe track slurry', 'V_st', 'bbl'],
    total_slurry_bbl: ['Total slurry', 'V_slurry', 'bbl'],
    spacer_bbl: ['Spacer', 'V_sp', 'bbl'],
    displacement_to_bump_bbl: ['Displacement to the float collar', 'V_disp', 'bbl'],
    top_of_cement_from_slurry_ft: ['Top of cement from the slurry volume', 'MD_toc', 'ft'],
  },
  plot: () => ({
    checked: () => 'Slurry, spacer and displacement volumes of one casing string by circular area times length',
    still: 'tapered strings, liner laps, rat hole, surface lines, losses, placement pressures and bond quality',
    limit: { none: 'No limit is an input: the volumes are not compared with a pump or tank capacity.' },
    sweep: { input: 'excess', span: [0.5, 1.5], y: 'total_slurry_bbl' },
  }),
  answer: (i, r, n) => `Total slurry ${n(r.total_slurry_bbl)} bbl (annulus ${n(r.nominal_annular_slurry_bbl)} bbl, excess `
    + `${n(r.annular_excess_bbl)} bbl, shoe track ${n(r.shoe_track_bbl)} bbl); spacer ${n(r.spacer_bbl)} bbl; displacement `
    + `${n(r.displacement_to_bump_bbl)} bbl.`,
};
