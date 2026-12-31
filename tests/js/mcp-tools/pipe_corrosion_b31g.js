'use strict';

// Refused inputs and overflow fields for pipe_corrosion_b31g (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing safety factor', a => { delete a.safety_factor; }, /safety_factor: field required/],
    ['missing MAOP', a => { delete a.maop_mpa; }, /maop_mpa: field required/],
    ['depth above 80 %', a => { a.depth_pct_wall = 81; }, /depth_pct_wall: must be at most 80/],
    ['negative depth', a => { a.depth_pct_wall = -5; }, /depth_pct_wall/],
    ['zero length', a => { a.length_mm = 0; }, /length_mm/],
    ['zero safety factor', a => { a.safety_factor = 0; }, /safety_factor/],
    ['a wall that leaves no bore', a => { a.wall_mm = 200; }, /wall_mm must be less than half of od_mm/],
    ['a diameter above range', a => { a.od_mm = SENTINEL; }, /od_mm/],
    ['a field the tool does not take', a => { a.method = 'modified_b31g'; }, /unknown field/],
  ],
  overflowFields: ['od_mm', 'length_mm', 'smys_mpa', 'maop_mpa'],
};
