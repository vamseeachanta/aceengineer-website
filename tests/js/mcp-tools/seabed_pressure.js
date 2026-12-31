'use strict';

// Refused inputs and overflow fields for seabed_pressure (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing surface pressure', a => { delete a.surface_pressure_pa; }, /surface_pressure_pa: field required/],
    ['density in ppg field', a => { a.density_ppg = 18; }, /unknown field/],
    ['zero density', a => { a.density_kg_m3 = 0; }, /density_kg_m3: must be greater than 0/],
    ['density above range', a => { a.density_kg_m3 = SENTINEL; }, /density_kg_m3: must be at most 5000/],
    ['negative height', a => { a.height_m = -10; }, /height_m: must be at least 0/],
    ['height in feet above range', a => { a.height_m = 40000; }, /height_m: must be at most 12000/],
    ['gravity in ft/s2', a => { a.gravity_m_s2 = 32.2; }, /gravity_m_s2: must be at most 10/],
    ['negative surface pressure', a => { a.surface_pressure_pa = -1; }, /surface_pressure_pa: must be at least 0/],
    ['text density', a => { a.density_kg_m3 = 'about 1025'; }, /density_kg_m3: must be a number/],
  ],
  overflowFields: ['surface_pressure_pa'],
};
