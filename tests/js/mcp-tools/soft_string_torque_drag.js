'use strict';

// Refused inputs and overflow fields for soft_string_torque_drag (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['one survey station', a => { a.survey = [a.survey[0]]; }, /survey: must have at least 2 items/],
    ['a survey that does not start at the top', a => { a.survey[0].measured_depth_m = 10; }, /survey: must start at measured depth 0/],
    ['measured depths that do not increase', a => { a.survey[2].measured_depth_m = 400; }, /survey: measured depths must increase/],
    ['an inclination over 180 deg', a => { a.survey[1].inclination_deg = 190; }, /inclination_deg: must be at most 180/],
    ['a string longer than the survey', a => { a.sections[1].length_m = 3000; }, /sections: string length 3200\.000 m exceeds the last survey depth/],
    ['a negative friction factor', a => { a.friction_open = -0.1; }, /friction_open: must be at least 0/],
    ['no casing shoe', a => { delete a.casing_shoe_md_m; }, /casing_shoe_md_m: field required/],
    ['a section without OD', a => { delete a.sections[0].od_m; }, /od_m: field required/],
    ['weight on bit as tension', a => { a.bit_weight_kn = -10; }, /bit_weight_kn: must be at least 0/],
    ['a field the engine does not take', a => { a.hole_size_m = 0.2159; }, /unknown field/],
  ],
  overflowFields: ['mud_density_kg_m3', 'friction_open'],
  // No code clause is applied: a published paper (SPE-11380-PA), named in references.
  uncited: true,
};
