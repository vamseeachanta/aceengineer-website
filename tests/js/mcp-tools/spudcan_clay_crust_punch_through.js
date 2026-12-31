'use strict';

// Refused inputs and overflow fields for spudcan_clay_crust_punch_through (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['crust weaker than the soft clay', a => { a.su_crust_kpa = 10; }, /su_crust_kpa: the crust must be stronger/],
    ['cone factor too weak to lift the crust above the soft clay', a => { a.su_crust_kpa = 20; a.crust_cone_factor = 0.5; }, /su_crust_kpa: the crust must be stronger/],
    ['soft-clay bottom above the crust base', a => { a.soft_bottom_m = 2; }, /soft_bottom_m: must lie below the crust base/],
    ['a depth grid is not offered', a => { a.depths_m = [1, 10]; }, /unknown field/],
    ['no preload', a => { delete a.preload_kn; }, /preload_kn: field required/],
    ['preload as text', a => { a.preload_kn = 'about 30000'; }, /preload_kn: must be a number/],
    ['diameter above range', a => { a.diameter_m = SENTINEL; }, /diameter_m: must be at most 30/],
  ],
  overflowFields: ['preload_kn', 'su_crust_kpa'],
};
