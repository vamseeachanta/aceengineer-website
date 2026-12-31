'use strict';

// Refused inputs and overflow fields for pipe_wall_thickness (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing pressure', a => { delete a.design_pressure_mpa; }, /design_pressure_mpa: field required/],
    ['unknown top-level field', a => { a.design_temperature_c = 100; }, /unknown field/],
    ['unknown code field', a => { a.b31_8.location_class = 3; }, /unknown field/],
    ['missing B31.8 derating factor', a => { delete a.b31_8.temperature_derating_factor; }, /b31_8.temperature_derating_factor: field required/],
    ['zero pressure', a => { a.design_pressure_mpa = 0; }, /design_pressure_mpa: must be greater than 0/],
    ['diameter above range', a => { a.outside_diameter_mm = SENTINEL; }, /outside_diameter_mm: must be at most 2500/],
    ['negative corrosion allowance', a => { a.corrosion_allowance_mm = -1; }, /corrosion_allowance_mm: must be at least 0/],
    ['mill tolerance above range', a => { a.mill_undertolerance_fraction = 0.5; }, /mill_undertolerance_fraction: must be at most 0.3/],
    ['text pressure', a => { a.design_pressure_mpa = 'about 10'; }, /design_pressure_mpa: must be a number/],
    ['B31.4 design factor above 0.72', a => { a.b31_4.design_factor = 0.8; }, /b31_4.design_factor: must be at most 0.72/],
    ['B31.8 design factor above 0.80', a => { a.b31_8.design_factor = 0.9; }, /b31_8.design_factor: must be at most 0.8/],
    ['joint efficiency above 1', a => { a.b31_1.joint_efficiency = 1.1; }, /b31_1.joint_efficiency: must be at most 1/],
    ['zero weld strength factor', a => { a.b31_3.weld_strength_factor = 0; }, /b31_3.weld_strength_factor: must be greater than 0/],
    ['negative y', a => { a.b31_3.y = -0.1; }, /b31_3.y: must be at least 0/],
    ['code block not an object', a => { a.b31_1 = 1; }, /b31_1: must be object/],
    ['no code block', a => { delete a.b31_1; delete a.b31_3; delete a.b31_4; delete a.b31_8; }, /at least one of b31_1/],
    ['SMTS missing with B31.3', a => { delete a.smts_mpa; }, /smts_mpa is required/],
    ['SMYS missing with B31.8', a => { delete a.smys_mpa; }, /smys_mpa is required/],
    ['SMYS above SMTS', a => { a.smys_mpa = 450; }, /smys_mpa must not exceed smts_mpa/],
    ['B31.3 stress above SMTS/3', a => { a.b31_3.allowable_stress_mpa = 139; }, /b31_3\.allowable_stress_mpa must be at most SMTS\/3 = 138\.0 MPa, the B31\.3 tensile basis, received 139 MPa\. Use the allowable stress/],
    ['B31.1 special consideration', a => { a.design_pressure_mpa = 50; delete a.b31_3; }, /B31.1: P\/\(SE\) above 0.385/],
    ['B31.4 wall at or above D/6', a => { a.corrosion_allowance_mm = 25; a.outside_diameter_mm = 168.3; delete a.b31_1; delete a.b31_3; }, /B31\.4: the ordered wall, [\d.]+ mm, reaches D\/6 = outside_diameter_mm \/ 6 = 28\.05 mm.*Received: design_pressure_mpa [\d.]+ MPa; outside_diameter_mm 168\.3 mm; corrosion_allowance_mm 25 mm\./],
  ],
  overflowFields: ['design_pressure_mpa'],
};
