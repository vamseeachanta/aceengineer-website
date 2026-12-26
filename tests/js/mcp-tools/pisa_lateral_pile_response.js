'use strict';

// Refused inputs and overflow fields for pisa_lateral_pile_response (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['a sand field in a clay layer', a => { a.layers[0].relative_density = 0.5; }, /relative_density is not an input of pisa_cowden_clay_py/],
    ['a clay layer without G0', a => { delete a.layers[0].g0_kpa; }, /needs g0_kpa; there are no defaults/],
    ['layers not reaching the toe', a => { a.layers[1].bottom_m = 20; }, /cover the embedded length/],
    ['a gap between layers', a => { a.layers[1].top_m = 13; }, /top_m must equal bottom_m of the layer above/],
    ['su in Pa', a => { a.layers[0].su_kpa = 80000; }, /su_kpa: must be greater than 0 and at most 1000/],
    ['a relative density in per cent', a => { a.soil_method = 'pisa_dunkirk_sand_py'; a.layers = [{ top_m: 0, bottom_m: 32, gamma_kn_m3: 10, relative_density: 60, g0_kpa: 5e4 }]; },
      /relative_density: must be at most 1/],
    ['a matlock method is not offered here', a => { a.soil_method = 'matlock_1970_soft_clay'; }, /soil_method/],
    ['head shear beyond the range', a => { a.head_shear_kn = 2e5; }, /head_shear_kn: must be between -100000 and 100000/],
    ['diameter above range', a => { a.diameter_m = SENTINEL; }, /diameter_m: must be at most 15/],
    ['a components field is not offered', a => { a.pisa_components = 'all'; }, /unknown field/],
  ],
  overflowFields: ['head_shear_kn', 'ei_kn_m2'],
};
