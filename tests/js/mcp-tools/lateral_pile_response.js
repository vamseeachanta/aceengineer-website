'use strict';

// Refused inputs and overflow fields for lateral_pile_response (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['a sand field in a clay layer', a => { a.layers[0].c1 = 3; }, /c1 is not an input of matlock_1970_soft_clay/],
    ['a clay layer without eps50', a => { delete a.layers[0].eps50; }, /needs eps50; there are no defaults/],
    ['layers not reaching the toe', a => { a.layers[0].bottom_m = 20; }, /cover the embedded length/],
    ['a gap between layers', a => { a.layers = [{ ...a.layers[0], bottom_m: 10 }, { ...a.layers[0], top_m: 12 }]; },
      /top_m must equal bottom_m of the layer above/],
    ['su in Pa', a => { a.layers[0].su_kpa = 20000; }, /su_kpa: must be greater than 0 and at most 1000/],
    ['zero eps50', a => { a.layers[0].eps50 = 0; }, /eps50: must be greater than 0/],
    ['head shear beyond the range', a => { a.head_shear_kn = 2e5; }, /head_shear_kn: must be between -100000 and 100000/],
    ['an unknown method', a => { a.soil_method = 'pisa_monopile'; }, /soil_method/],
    ['diameter above range', a => { a.diameter_m = SENTINEL; }, /diameter_m: must be at most 15/],
    ['a numerics field is not offered', a => { a.nodes = 241; }, /unknown field/],
  ],
  overflowFields: ['head_shear_kn', 'ei_kn_m2'],
};
