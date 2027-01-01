'use strict';

// Refused inputs and overflow fields for pipe_pressure_containment_dnv (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing safety class', a => { delete a.safety_class; }, /safety_class: field required/],
    ['unknown safety class', a => { a.safety_class = 'medium'; }, /safety_class: must be one of/],
    ['external pressure', a => { a.external_pressure_mpa = 5; }, /unknown field/],
    ['diameter above range', a => { a.outside_diameter_m = SENTINEL; }, /outside_diameter_m: must be at most 5/],
    ['negative bore', a => { a.outside_diameter_m = 0.03; }, /must exceed twice wall_thickness_m/],
    ['yield above tensile', a => { a.smts_mpa = 400; }, /smts_mpa must be at least smys_mpa/],
    ['negative tolerance', a => { a.fabrication_tolerance_pct = -12.5; }, /fabrication_tolerance_pct: must be at least 0/],
    ['negative corrosion', a => { a.corrosion_allowance_m = -0.001; }, /corrosion_allowance_m: must be at least 0/],
    ['wall consumed', a => { a.corrosion_allowance_m = 0.02; }, /after fabrication_tolerance_pct and corrosion_allowance_m must be positive/],
    ['de-rating at SMYS', a => { a.temperature_derating_mpa = 448; }, /temperature_derating_mpa must be less than smys_mpa/],
    ['design pressure above range', a => { a.design_pressure_mpa = SENTINEL; }, /design_pressure_mpa: must be at most 200/],
    ['text strength', a => { a.smys_mpa = 'about 448'; }, /smys_mpa: must be a number/],
  ],
  overflowFields: ['design_pressure_mpa'],
};
