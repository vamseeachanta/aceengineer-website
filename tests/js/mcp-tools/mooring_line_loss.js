'use strict';

// Refused inputs and overflow fields for mooring_line_loss (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing load heading', a => { delete a.load_deg; }, /load_deg: field required/],
    ['two lines only', a => { a.lines = a.lines.slice(0, 2); }, /lines: must have at least 3 items/],
    ['thirteen lines', a => { a.lines = Array.from({ length: 13 }, () => a.lines[0]); }, /lines: must have at most 12 items/],
    ['depth in feet above range', a => { a.water_depth_m = SENTINEL; }, /water_depth_m: must be at most 3000/],
    ['unknown field', a => { a.current_m_s = 1; }, /unknown field/],
    ['segment with three numbers', a => { a.lines[0].segs = [[1000, 1.5, 700000]]; }, /must have at least 4 items/],
    ['buoyant segment', a => { a.lines[0].segs = [[1000, -0.1, 700000, 8000]]; }, /must be greater than 0/],
    ['fairlead below the seabed', a => { a.lines[0].xyz_m = [30, 0, -300]; }, /fairlead z of line 1 must be between -water_depth_m and 0/],
    ['centre needs an azimuth', a => { a.lines[0].xyz_m = [0, 0, -10]; }, /line 1 needs az_deg/],
    ['fairlead on the bed', a => { a.lines[0].xyz_m[2] = -200; }, /fairlead z of line 1/],
    ['pretension below hanging weight', a => { a.lines[0].pre_kn = 100; }, /below the weight/],
    ['weight in N/m', a => { a.lines[0].segs = [[1000, 1500, 700000, 8000]]; }, /segs must be at most 10000 m, 20 kN\/m/],
  ],
  overflowFields: ['water_depth_m', 'load_kn', 'load_deg'],
};
