'use strict';

// Refused inputs and overflow fields for bollard_pull_required (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing efficiency', a => { delete a.tug_efficiency; }, /tug_efficiency: field required/],
    ['towing speed', a => { a.tow_speed_m_s = 2; }, /unknown field/],
    ['wind part without area', a => { delete a.wind_parts[0].area_m2; }, /wind_parts\.0\.area_m2: field required/],
    ['negative wind coefficient', a => { a.wind_parts[1].height_coefficient = -1; }, /wind_parts\.1\.height_coefficient: must be at least 0/],
    ['too many wind parts', a => { a.wind_parts = Array(51).fill(a.wind_parts[0]); }, /wind_parts: must have at most 50 items/],
    ['wind speed above range', a => { a.wind_speed_m_s = SENTINEL; }, /wind_speed_m_s: must be at most 100/],
    ['negative current', a => { a.current_speed_m_s = -1; }, /current_speed_m_s: must be at least 0/],
    ['zero beam', a => { a.beam_m = 0; }, /beam_m: must be at least 0.1/],
    ['reflection above 1', a => { a.reflection_coefficient = 1.1; }, /reflection_coefficient: must be at most 1/],
    ['efficiency as a percentage', a => { a.tug_efficiency = 80; }, /tug_efficiency: must be at most 1/],
    ['text wave height', a => { a.hs_m = 'about 2.4'; }, /hs_m: must be a number/],
  ],
  overflowFields: ['beam_m'],
};
