'use strict';

// Refused inputs and overflow fields for casing_kick_tolerance (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

// No default exists for a design decision: leaving one out is refused.
const required = ['trip_margin_ppg', 'kick_margin_ppg', 'kick_intensity_ppg', 'influx_density_ppg', 'minimum_volume_bbl'];

module.exports = {
  badInputs: [
    ...required.map(field => [`missing ${field}`, a => { delete a[field]; }, new RegExp(`${field}: field required`)]),
    ['mud weight given directly', a => { a.mud_weight_ppg = 15.5; }, /unknown field/],
    ['shoe below the bottom', a => { a.shoe_depth_ft = 12500; }, /shoe_depth_ft must be less than section_bottom_depth_ft/],
    ['no open hole', a => { a.shoe_depth_ft = a.section_bottom_depth_ft; }, /shoe_depth_ft must be less than/],
    ['pipe as wide as the hole', a => { a.pipe_diameter_in = a.hole_diameter_in; }, /pipe_diameter_in must be less than hole_diameter_in/],
    ['influx as dense as the mud', a => { a.influx_density_ppg = 15.5; }, /influx_density_ppg must be less than the mud weight/],
    ['negative kick intensity', a => { a.kick_intensity_ppg = -0.5; }, /kick_intensity_ppg: must be at least 0/],
    ['negative margin', a => { a.kick_margin_ppg = -0.5; }, /kick_margin_ppg: must be at least 0/],
    ['mud weight in kg/m3', a => { a.pore_emw_at_bottom_ppg = 1797; }, /pore_emw_at_bottom_ppg: must be at most 30/],
    ['hole in mm', a => { a.hole_diameter_in = 311.15; }, /hole_diameter_in: must be at most 60/],
    ['depth above range', a => { a.section_bottom_depth_ft = SENTINEL; }, /section_bottom_depth_ft: must be at most 40000/],
    ['text volume', a => { a.minimum_volume_bbl = 'about 10'; }, /minimum_volume_bbl: must be a number/],
    ['null influx density', a => { a.influx_density_ppg = null; }, /influx_density_ppg: must not be null/],
    ['influx reaches the shoe', a => { a.shoe_depth_ft = 11900; }, /neither a pass nor a fail/],
  ],
  overflowFields: ['section_bottom_depth_ft', 'minimum_volume_bbl'],
};
