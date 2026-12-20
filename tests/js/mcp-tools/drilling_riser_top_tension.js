'use strict';

// Refused inputs and overflow fields for drilling_riser_top_tension (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['production riser', a => { a.riser_type = 'production'; }, /riser_type: this minimum top tension is the API RP 16Q method for marine drilling risers/],
    ['missing efficiency', a => { delete a.efficiency; }, /efficiency: field required/],
    ['efficiency as a percentage', a => { a.efficiency = 90; }, /efficiency: must be at most 1/],
    ['one tensioner', a => { a.tensioners = 1; }, /tensioners: must be at least 2/],
    ['fleet-angle factor below one', a => { a.fleet_factor = 0.98; }, /fleet_factor: must be at least 1/],
    ['negative slip-ring tension', a => { a.buoyancy_kn = 12000; }, /the minimum slip-ring tension is -738\.069 kN, below zero/],
    ['seawater density in kN/m3', a => { a.seawater_kg_m3 = 10.05; }, /seawater_kg_m3: must be at least 900/],
    ['weight above range', a => { a.flooded_weight_kn = SENTINEL * 3; }, /flooded_weight_kn: must be at most 200000/],
    ['text weight', a => { a.flooded_weight_kn = '9000'; }, /flooded_weight_kn: must be a number/],
  ],
  overflowFields: ['flooded_weight_kn'],
  uncited: true,
};
