'use strict';

// Refused inputs and overflow fields for wave_number (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing depth', a => { delete a.water_depth_m; }, /water_depth_m: field required/],
    ['wave height', a => { a.wave_height_m = 2; }, /unknown field/],
    ['zero period', a => { a.period_s = 0; }, /period_s: must be at least 0.1/],
    ['negative period', a => { a.period_s = -10; }, /period_s: must be at least 0.1/],
    ['period above range', a => { a.period_s = SENTINEL; }, /period_s: must be at most 90000/],
    ['zero depth', a => { a.water_depth_m = 0; }, /water_depth_m: must be at least 0.01/],
    ['depth above range', a => { a.water_depth_m = SENTINEL; }, /water_depth_m: must be at most 12000/],
    ['gravity in ft/s2', a => { a.gravity_m_s2 = 32.174; }, /gravity_m_s2: must be at most 9.9/],
    ['text period', a => { a.period_s = 'about 10'; }, /period_s: must be a number/],
    ['null depth', a => { a.water_depth_m = null; }, /water_depth_m: must not be null/],
  ],
  overflowFields: ['period_s'],
};
