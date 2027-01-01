'use strict';

// Refused inputs and overflow fields for thermal_growth (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing coefficient', a => { delete a.expansion_coefficient_per_c; }, /expansion_coefficient_per_c: field required/],
    ['unknown restraint field', a => { a.anchored = true; }, /unknown field/],
    ['negative length', a => { a.length_m = -1; }, /length_m: must be at least 0/],
    ['length above range', a => { a.length_m = 1e6; }, /length_m: must be at most 100000/],
    ['negative coefficient', a => { a.expansion_coefficient_per_c = -1e-5; }, /expansion_coefficient_per_c: must be at least 0/],
    ['coefficient entered in 1e-6 units', a => { a.expansion_coefficient_per_c = 12; }, /expansion_coefficient_per_c: must be at most 0.0001/],
    ['temperature change above range', a => { a.temperature_change_c = SENTINEL; }, /temperature_change_c: must be at most 500/],
    ['text temperature change', a => { a.temperature_change_c = 'about 50'; }, /temperature_change_c: must be a number/],
    ['growth that underflows', a => { a.length_m = 1e-300; a.expansion_coefficient_per_c = 1e-300; a.temperature_change_c = 1e-300; }, /numeric range/],
  ],
  overflowFields: ['length_m'],
};
