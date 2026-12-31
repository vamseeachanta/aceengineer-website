'use strict';

// Refused inputs and overflow fields for riser_top_tension (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['a production riser', a => { a.riser_type = 'production'; }, /riser_type: this tool answers drilling risers only/],
    ['no riser type', a => { delete a.riser_type; }, /riser_type: field required/],
    ['no efficiency: rig data, never assumed', a => { delete a.efficiency; }, /efficiency: field required/],
    ['all tensioners lost', a => { a.n_lost = 6; }, /n_lost: must be below tensioners/],
    ['efficiency in percent', a => { a.efficiency = 90; }, /efficiency: must be at most 1/],
    ['fleet-angle factor below 1', a => { a.fleet_factor = 0.98; }, /fleet_factor: must be at least 1/],
    ['buoyancy factor above 1', a => { a.f_bt = 1.04; }, /f_bt: must be at most 1/],
    ['net uplift at the slip ring', a => { a.buoyancy_kn = 6000; }, /the slip-ring tension is -381\.05 kN/],
    ['mud density in kg/m3', a => { a.mud_kn_m3 = 1430; }, /mud_kn_m3: must be at most 30/],
    ['fractional tensioner count', a => { a.tensioners = 6.5; }, /tensioners: must be a whole number/],
    ['weight as text', a => { a.weight_kn = 'about 4000'; }, /weight_kn: must be a number/],
    ['mud column above range', a => { a.mud_column_m = SENTINEL; }, /mud_column_m: must be at most 5,?000/],
    ['a stroke field is not offered', a => { a.stroke_m = 15; }, /unknown field/],
  ],
  overflowFields: ['weight_kn', 'buoyancy_kn'],
};
