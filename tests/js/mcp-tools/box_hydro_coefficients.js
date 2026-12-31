'use strict';

// Refused inputs and overflow fields for box_hydro_coefficients (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['submerged weight equal to the weight in air', a => { a.weight_water_te = a.weight_air_te; }, /weight_water_te: must be below weight_air_te/],
    ['x-face L/D below table T1', a => { a.length_m = 1; }, /table T1: ratio/],
    ['perforation above 50 percent', a => { a.perforation_pct = 60; }, /perforation_pct: must be at most 50/],
    ['no zg', a => { delete a.zg_m; }, /zg_m: field required/],
    ['height as text', a => { a.height_m = 'about 0.5'; }, /height_m: must be a number/],
    ['length above range', a => { a.length_m = SENTINEL; }, /length_m: must be at most 200/],
    ['a water density is not an input', a => { a.rho_te_m3 = 1.03; }, /unknown field/],
  ],
  overflowFields: ['weight_air_te', 'xg_m'],
};
