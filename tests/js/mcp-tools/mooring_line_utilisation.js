'use strict';

// Refused inputs and overflow fields for mooring_line_utilisation (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['damaged without the lost line', a => { a.condition = 'damaged'; }, /damaged_line must be specified/],
    ['a lost line that is not listed', a => { a.condition = 'damaged'; a.damaged_line = 9; }, /must match exactly one line/],
    ['a lost line named for the intact case', a => { a.damaged_line = 1; }, /damaged condition only/],
    ['a lost line given by name', a => { a.condition = 'damaged'; a.damaged_line = 'L1'; }, /damaged_line: must be a whole number/],
    ['an anchor 30 km out', a => { a.lines[0].anchor_m = [30000, 0]; }, /within ±20000 m/],
    ['a fairlead in two coordinates', a => { a.lines[0].fairlead_m = [40, 0]; }, /fairlead_m: must have at least 3 items/],
    ['a fairlead in four coordinates', a => { a.lines[0].fairlead_m = [40, 0, -10, 1]; }, /fairlead_m takes 3 coordinates/],
    ['line 0 lost', a => { a.condition = 'damaged'; a.damaged_line = 0; }, /must match exactly one line: give 1 to 4/],
    ['a dynamic factor below 1', a => { a.dynamic_factor = 0.8; }, /dynamic_factor: must be at least 1/],
    ['an offset that lifts a line off its anchor', a => { a.offset_m = -15; }, /outside the grounded catenary range/],
    ['one line only', a => { a.lines = a.lines.slice(0, 1); }, /lines: must have at least 2 items/],
    ['a transient condition', a => { a.condition = 'transient'; }, /condition/],
    ['a fairlead above range', a => { a.lines[0].fairlead_m = [40, 0, 60]; }, /at most 50 m/],
    ['a pretension input, which the geometry sets', a => { a.lines[0].pretension_kn = 500; }, /unknown field/],
    ['an MBS above range', a => { a.lines[0].mbs_kn = 10 * SENTINEL; }, /mbs_kn: must be at most 100000/],
  ],
  overflowFields: ['water_depth_m'],
};
