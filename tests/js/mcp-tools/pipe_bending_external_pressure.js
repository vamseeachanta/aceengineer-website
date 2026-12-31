'use strict';

// Refused inputs and overflow fields for pipe_bending_external_pressure (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing ovality', a => { delete a.ovality_percent; }, /ovality_percent: field required/],
    ['missing internal pressure', a => { delete a.internal_pressure_mpa; }, /internal_pressure_mpa: field required/],
    ['unknown manufacture', a => { a.manufacturing = 'welded'; }, /manufacturing: must be one of/],
    ['unknown load condition', a => { a.load_condition = 'operational'; }, /load_condition: must be one of/],
    ['axial tension', a => { a.effective_tension_kn = 100; }, /unknown field/],
    ['negative strain', a => { a.bending_strain_percent = -0.1; }, /bending_strain_percent: must be at least 0/],
    ['strain above range', a => { a.bending_strain_percent = SENTINEL; }, /bending_strain_percent: must be at most 10/],
    ['net internal pressure', a => { a.internal_pressure_mpa = 20; }, /internal_pressure_mpa must be at most external_pressure_mpa/],
    ['D/t above 50', a => { a.wall_thickness_m = 0.004; }, /must not exceed 50/],
    ['wall of half the diameter', a => { a.wall_thickness_m = a.outside_diameter_m / 2; }, /must exceed twice wall_thickness_m/],
    ['text pressure', a => { a.external_pressure_mpa = 'about 12'; }, /external_pressure_mpa: must be a number/],
  ],
  overflowFields: ['external_pressure_mpa'],
};
