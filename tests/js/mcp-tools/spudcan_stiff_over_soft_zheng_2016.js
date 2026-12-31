'use strict';

// Refused inputs and overflow fields for spudcan_stiff_over_soft_zheng_2016 (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['soft clay as strong as the stiff layer', a => { a.su_soft_kpa = 36; }, /su_soft_kpa: must be weaker than su_crust_kpa/],
    ['a negative soft-clay gradient', a => { a.soft_gradient_kpa_m = -1; }, /soft_gradient_kpa_m: must be at least 0/],
    ['a zero lower bound', a => { a.q_u0_kpa = 0; }, /q_u0_kpa: must be greater than 0/],
    ['a skirt length is not offered', a => { a.skirt_m = 1; }, /unknown field/],
    ['no stiff-layer thickness', a => { delete a.crust_thickness_m; }, /crust_thickness_m: field required/],
    ['strength as text', a => { a.su_crust_kpa = 'about 36'; }, /su_crust_kpa: must be a number/],
    ['diameter above range', a => { a.diameter_m = SENTINEL; }, /diameter_m: must be at most 30/],
  ],
  overflowFields: ['su_crust_kpa', 'q_u0_kpa'],
};
