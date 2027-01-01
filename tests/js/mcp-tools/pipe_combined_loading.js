'use strict';

// Refused inputs and overflow fields for pipe_combined_loading (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing tension', a => { delete a.effective_tension_kn; }, /effective_tension_kn: field required/],
    ['missing load condition', a => { delete a.load_condition; }, /load_condition: field required/],
    ['unknown load condition', a => { a.load_condition = 'accidental'; }, /load_condition: must be one of/],
    ['bending moment', a => { a.bending_moment_knm = 100; }, /unknown field/],
    ['net external pressure', a => { a.external_pressure_mpa = 30; }, /internal_pressure_mpa must be at least external_pressure_mpa/],
    ['negative pressure', a => { a.internal_pressure_mpa = -1; }, /internal_pressure_mpa: must be at least 0/],
    ['tension above range', a => { a.effective_tension_kn = SENTINEL * 1000; }, /effective_tension_kn: must be at most 1000000/],
    ['wall of half the diameter', a => { a.wall_thickness_m = a.outside_diameter_m / 2; }, /must exceed twice wall_thickness_m/],
    ['tensile below yield', a => { a.smts_mpa = 400; }, /smts_mpa must be at least smys_mpa/],
    ['text pressure', a => { a.internal_pressure_mpa = 'about 20'; }, /internal_pressure_mpa: must be a number/],
  ],
  overflowFields: ['effective_tension_kn'],
};
