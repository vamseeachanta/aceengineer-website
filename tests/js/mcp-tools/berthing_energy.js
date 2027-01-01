'use strict';

// Refused inputs and overflow fields for berthing_energy (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing fender', a => { delete a.fender_rated_energy_kj; }, /fender_rated_energy_kj: field required/],
    ['deadweight field', a => { a.deadweight_t = 40000; }, /unknown field/],
    ['zero displacement', a => { a.displacement_t = 0; }, /displacement_t: must be at least 1/],
    ['negative speed', a => { a.approach_speed_m_s = -0.1; }, /approach_speed_m_s: must be at least 0/],
    ['speed above range', a => { a.approach_speed_m_s = SENTINEL; }, /approach_speed_m_s: must be at most 5/],
    ['zero rated energy', a => { a.fender_rated_energy_kj = 0; }, /fender_rated_energy_kj: must be at least 0.001/],
    ['added mass below 1', a => { a.mass_coefficient = 0.8; }, /mass_coefficient: must be at least 1/],
    ['eccentricity above 1', a => { a.eccentricity_coefficient = 1.2; }, /eccentricity_coefficient: must be at most 1/],
    ['zero softness', a => { a.softness_coefficient = 0; }, /softness_coefficient: must be greater than 0/],
    ['text displacement', a => { a.displacement_t = 'about 50000'; }, /displacement_t: must be a number/],
  ],
  overflowFields: ['displacement_t'],
};
