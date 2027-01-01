'use strict';

// Refused inputs and overflow fields for ovality_collapse (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing ovality', a => { delete a.ovality_fraction; }, /ovality_fraction: field required/],
    ['unknown design factor', a => { a.design_factor = 0.7; }, /unknown field/],
    ['negative ovality', a => { a.ovality_fraction = -0.001; }, /ovality_fraction: must be at least 0/],
    ['ovality above range', a => { a.ovality_fraction = SENTINEL; }, /ovality_fraction: must be at most 0.05/],
    ['diameter below range', a => { a.outside_diameter_m = 0.001; }, /outside_diameter_m: must be at least 0.01/],
    ['wall above range', a => { a.wall_thickness_m = SENTINEL; }, /wall_thickness_m: must be at most 0.25/],
    ['zero yield strength', a => { a.smys_mpa = 0; }, /smys_mpa: must be at least 1/],
    ['low modulus', a => { a.youngs_modulus_mpa = 1; }, /youngs_modulus_mpa: must be at least 100000/],
    ['Poisson ratio of 0.5', a => { a.poisson_ratio = 0.5; }, /poisson_ratio: must be less than 0.5/],
    ['text ovality', a => { a.ovality_fraction = 'about 0.005'; }, /ovality_fraction: must be a number/],
    ['wall at half the diameter', a => { a.outside_diameter_m = 0.1; a.wall_thickness_m = 0.05; }, /must exceed twice wall_thickness_m/],
  ],
  overflowFields: ['ovality_fraction'],
};
