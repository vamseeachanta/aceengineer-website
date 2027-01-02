'use strict';

// Refused inputs and overflow fields for shut_in_wellhead_pressure (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['a C7+ fraction', a => { a.composition = { ...a.composition, 'C7+': 1 }; }, /C7\+/],
    ['an empty composition', a => { a.composition = {}; }, /composition: must have a positive total/],
    ['a negative mole fraction', a => { a.composition = { ...a.composition, C1: -1 }; }, /composition\.C1: must be at least 0/],
    ['a bottom-hole pressure below atmospheric', a => { a.p_bh_psia = 10; }, /p_bh_psia: must be at least 14\.7/],
    ['a negative depth', a => { a.tvd_ft = -1; }, /tvd_ft: must be at least 0/],
    ['a step below the range', a => { a.step_ft = 1; }, /step_ft: must be at least 10/],
    ['no bottom-hole temperature', a => { delete a.t_bh_f; }, /t_bh_f: field required/],
    ['a pressure as text with a unit', a => { a.p_bh_psia = '10000 psia'; }, /p_bh_psia: must be a number/],
    ['a gas gravity is not offered', a => { a.gamma_g = 0.65; }, /unknown field/],
    ['depth above range', a => { a.tvd_ft = SENTINEL; }, /tvd_ft: must be at most 40000/],
  ],
  overflowFields: ['p_bh_psia', 'tvd_ft'],
};
