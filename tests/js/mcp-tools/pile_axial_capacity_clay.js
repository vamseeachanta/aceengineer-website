'use strict';

// Refused inputs and overflow fields for pile_axial_capacity_clay (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing strength', a => { delete a.undrained_shear_strength_kpa; }, /undrained_shear_strength_kpa: field required/],
    ['soil layers', a => { a.layers = []; }, /unknown field/],
    ['diameter below range', a => { a.outside_diameter_m = 0.2; }, /outside_diameter_m: must be at least 0.3/],
    ['diameter in millimetres', a => { a.outside_diameter_m = 1000; }, /outside_diameter_m: must be at most 3/],
    ['short pile', a => { a.embedded_length_m = 5; }, /embedded_length_m: must be at least 10/],
    ['strength above range', a => { a.undrained_shear_strength_kpa = SENTINEL; }, /undrained_shear_strength_kpa: must be at most 200/],
    ['zero overburden', a => { a.effective_overburden_kpa = 0; }, /effective_overburden_kpa: must be at least 10/],
    ['bearing factor for sand', a => { a.bearing_capacity_factor = 40; }, /bearing_capacity_factor: must be at most 12/],
    ['text length', a => { a.embedded_length_m = 'about 30'; }, /embedded_length_m: must be a number/],
    ['neither wall nor tip condition', a => { delete a.wall_thickness_m; }, /give either wall_thickness_m.*not taken as plugged by default/],
    ['both wall and tip condition', a => { a.tip_condition = 'plugged'; }, /give either wall_thickness_m/],
    ['unknown tip condition', a => { delete a.wall_thickness_m; a.tip_condition = 'open'; }, /tip_condition/],
    ['wall in millimetres', a => { a.wall_thickness_m = 25; }, /wall_thickness_m: must be at most 0.25/],
    ['wall of half the diameter', a => { a.outside_diameter_m = 0.4; a.wall_thickness_m = 0.2; }, /wall_thickness_m must be less than half/],
    ['null overburden', a => { a.effective_overburden_kpa = null; }, /effective_overburden_kpa: must not be null/],
  ],
  overflowFields: ['undrained_shear_strength_kpa'],
};
