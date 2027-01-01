'use strict';

// Refused inputs and overflow fields for cement_volumes (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['a casing ID as large as its OD', a => { a.casing_id_in = 9.625; }, /casing_id_in must be less than casing_od_in/],
    ['a hole no larger than the casing', a => { a.hole_in = 9.625; }, /hole_in must be greater than casing_od_in/],
    ['a float collar below the shoe', a => { a.collar_ft = 10001; }, /collar_ft must not be deeper than shoe_ft/],
    ['a top of cement below the shoe', a => { a.toc_ft = 10001; }, /toc_ft must not be deeper than shoe_ft/],
    ['a spacer longer than the well', a => { a.spacer_ft = 10001; }, /spacer_ft must not exceed shoe_ft/],
    ['too little slurry for the shoe track', a => { a.slurry_bbl = 5; }, /slurry_bbl cannot fill the shoe track/],
    ['more slurry than the annulus holds', a => { a.slurry_bbl = 1000; }, /slurry_bbl exceeds/],
    ['no excess given', a => { delete a.excess; }, /excess: field required/],
    ['a field the engine does not take', a => { a.slurry_ppg = 15.8; }, /unknown field/],
  ],
  overflowFields: ['hole_in', 'shoe_ft'],
  // Geometry only: the volume balance has no code clause to cite.
  uncited: true,
};
