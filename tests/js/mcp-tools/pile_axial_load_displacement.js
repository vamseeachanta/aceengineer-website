'use strict';

// Refused inputs and overflow fields for pile_axial_load_displacement (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['no layers', a => { a.layers = []; }, /layers: must have at least 1 item/],
    ['clay without residual ratio', a => { delete a.layers[0].residual_ratio; }, /residual_ratio: clay needs/],
    ['residual ratio below the API range', a => { a.layers[0].residual_ratio = 0.5; }, /residual_ratio: must be at least 0\.7/],
    ['unknown soil type', a => { a.layers[2].soil_type = 'silt'; }, /soil_type: must be one of/],
    ['stiffness as text', a => { a.ea_kn = 'about 1.5e7'; }, /ea_kn: must be a number/],
    ['no end bearing', a => { delete a.end_bearing_kpa; }, /end_bearing_kpa: field required/],
    ['a tip displacement grid is not offered', a => { a.tip_displacements_m = [0.01]; }, /unknown field/],
    ['diameter above range', a => { a.diameter_m = SENTINEL; }, /diameter_m: must be at most 5/],
  ],
  overflowFields: ['ea_kn', 'end_bearing_kpa'],
};
