'use strict';

// Refused inputs and overflow fields for blowdown_fire_screen (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing flux', a => { delete a.q_kw_m2; }, /q_kw_m2: field required/],
    ['zero absorptivity', a => { a.alpha = 0; }, /alpha must be positive for a fire exposure/],
    ['eps above one', a => { a.eps = 1.5; }, /eps: must be at most 1/],
    ['emissivity above range', a => { a.eps = SENTINEL; }, /eps: must be at most 1/],
    ['a wall thicker than the radius', a => { a.wt_m = 0.3; }, /od_m \/ wt_m must be at least 20/],
    ['a thick wall, od 17 wall thicknesses', a => { a.wt_m = 0.03; }, /od_m \/ wt_m must be at least 20/],
    ['a strength curve of one point', a => { a.s_curve = [[20, 400]]; }, /s_curve/],
    ['a decreasing strength abscissa', a => { a.s_curve = [[820, 0], [20, 400]]; }, /s_curve abscissae must be strictly increasing/],
    ['a negative pressure', a => { a.p_curve = [[0, 10], [60, -1]]; }, /p_curve ordinates must be non-negative/],
    ['a curve that does not start at the initial pressure', a => { a.p_curve = [[0, 9], [60, 2]]; }, /must start at time 0 with the initial pressure/],
    ['a fire longer than a day', a => { a.fire_s = 90000; }, /fire_s must be at most 86400 s/],
    ['a zero fire duration', a => { a.fire_s = 0; }, /fire_s must be positive/],
    ['a field the tool does not take', a => { a.fire_water = {}; }, /unknown field/],
  ],
  overflowFields: ['q_kw_m2', 'rho_kg_m3'],
  // No code clause is applied: textbook relations named in references, and the user's own flux, properties and curves.
  uncited: true,
};
