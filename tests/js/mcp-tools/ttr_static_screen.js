'use strict';

// Refused inputs and overflow fields for ttr_static_screen (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['both tension inputs', a => { a.top_tension_n = 2.4e6; }, /top_tension_n: give exactly one of top_tension_n or tf/],
    ['neither tension input', a => { delete a.tf; }, /top_tension_n: give exactly one of top_tension_n or tf/],
    ['no minimum tension factor: the criterion is the user\'s', a => { delete a.tf_min; }, /tf_min: field required/],
    ['no stroke capacity', a => { delete a.stroke_cap_m; }, /stroke_cap_m: field required/],
    ['a tension factor of 1: no base tension', a => { a.tf = 1; }, /tf: must be above 1/],
    ['a minimum tension factor below 1', a => { a.tf_min = 0.9; }, /tf_min: a minimum tension factor is between 1 and 5/],
    ['a zero stroke capacity', a => { a.stroke_cap_m = 0; }, /stroke_cap_m: must be positive/],
    ['a negative spring', a => { a.base_k_nm_rad = -1; }, /base_k_nm_rad: must be at least 0/],
    ['wall thicker than half the diameter', a => { a.wt_m = 0.15; }, /wt_m: the wall thickness 0\.15 m must be positive and below half/],
    ['inner string wider than the bore', a => { a.inner = [{ od_m: 0.25, wt_m: 0.01 }]; }, /inner: an inner string of 0\.25 m/],
    ['inner string without a wall', a => { a.inner = [{ od_m: 0.1 }]; }, /inner: each inner string is \{ od_m, wt_m \}/],
    ['top tension below the riser weight', a => { delete a.tf; a.top_tension_n = 1.5e6; }, /top_tension_n: the base effective tension is -214,356 N: the top tension 1,500,000 N does not carry the 1,714,356 N submerged weight/],
    ['a riser that floats', a => { a.steel_kg_m3 = 1000; a.fluid_kg_m3 = 0; }, /steel_kg_m3: the submerged weight is -\d/],
    ['diameter in inches', a => { a.od_m = 10.75; }, /od_m: must be at most 1\.5/],
    ['modulus in Pa', a => { a.e_gpa = 207e9; }, /e_gpa: must be at most 1,?000/],
    ['length above range', a => { a.length_m = SENTINEL; }, /length_m: must be at most 4,?000/],
    ['length as text', a => { a.length_m = 'about 1500'; }, /length_m: must be a number/],
    ['a length below the 10 m tool limit', a => { a.length_m = 5; a.offset_m = 0.01; a.current_n_m = 0; }, /length_m: must be at least 10 m/],
    ['a top tension above ten times the riser weight', a => { delete a.tf; a.top_tension_n = 1e8; }, /top_tension_n: the tension factor 58\.3309 is above the tool limit of 10/],
    ['a VIV field is not offered', a => { a.strouhal = 0.2; }, /unknown field/],
  ],
  overflowFields: ['length_m', 'offset_m'],
};
