'use strict';

// Property spec for cement_volumes; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Invented casing strings: common hole and casing pairs, 1,000 to 25,000 ft, excess 0 to 1.
  cases: r => {
    const [hole, od, id] = pick(r, [[8.5, 7, 6.276], [12.25, 9.625, 8.681], [17.5, 13.375, 12.415], [26, 20, 19]]);
    const shoe = uniform(r, 1000, 25000);
    return {
      hole_in: hole, casing_od_in: od, casing_id_in: id, shoe_ft: shoe, collar_ft: shoe - uniform(r, 0, 200),
      excess: uniform(r, 0, 1), toc_ft: uniform(r, 0, 1) * shoe, spacer_ft: uniform(r, 0, 0.2) * shoe,
    };
  },
  // Every volume is a capacity times a length, so doubling every depth doubles each volume.
  scale: [{
    by: { shoe_ft: 2, collar_ft: 2, toc_ft: 2, spacer_ft: 2 },
    expect: { nominal_annular_slurry_bbl: 2, annular_excess_bbl: 2, shoe_track_bbl: 2, total_slurry_bbl: 2,
      spacer_bbl: 2, displacement_to_bump_bbl: 2 },
  }],
  dirs: {
    excess: ['+annular_excess_bbl', '+total_slurry_bbl', '+spacer_bbl'],
    hole_in: ['+nominal_annular_slurry_bbl', '+total_slurry_bbl', '+spacer_bbl'],
    toc_ft: ['-nominal_annular_slurry_bbl', '-total_slurry_bbl'],
    spacer_ft: ['+spacer_bbl'],
  },
};
