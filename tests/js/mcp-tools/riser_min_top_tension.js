'use strict';

// Refused inputs and overflow fields for riser_min_top_tension (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['production riser', a => { a.riser_type = 'production'; }, /riser_type: the tool covers drilling risers only\. .*production riser follows from its own design basis/],
    ['one tensioner only', a => { a.n_tensioners = 1; }, /n_tensioners: must be at least 2/],
    ['seawater density as an input', a => { a.seawater_density_kg_m3 = 1030; }, /seawater_density_kg_m3/],
    ['buoyancy outweighs the steel', a => { a.buoyancy_uplift_kn = 9000; }, /the slip-ring tension is -1\d\d\d kN, below zero/],
    ['missing efficiency', a => { delete a.efficiency; }, /efficiency: field required/],
    ['efficiency of zero', a => { a.efficiency = 0; }, /efficiency: must be greater than 0/],
    ['efficiency as a percentage', a => { a.efficiency = 90; }, /efficiency: must be at most 1/],
    ['mud density in ppg', a => { a.mud_density_kg_m3 = 11.7; }, /mud_density_kg_m3: must be at least 800/],
    ['bore in inches', a => { a.internal_diameter_m = 19; }, /internal_diameter_m: must be at most 1\.5/],
    ['fleet-angle factor below 1', a => { a.fleet_angle_factor = 0.98; }, /fleet_angle_factor: must be at least 1/],
    ['half a tensioner', a => { a.n_tensioners = 5.5; }, /n_tensioners: must be a whole number/],
    ['unknown riser type', a => { a.riser_type = 'workover'; }, /riser_type: must be one of/],
    ['weight above range', a => { a.steel_submerged_weight_kn = SENTINEL; }, /steel_submerged_weight_kn: must be at most 50000/],
    ['text weight', a => { a.steel_submerged_weight_kn = '6000'; }, /steel_submerged_weight_kn: must be a number/],
  ],
  overflowFields: ['steel_submerged_weight_kn'],
};
