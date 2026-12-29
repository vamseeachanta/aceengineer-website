'use strict';

// Refused inputs and overflow fields for well_path (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['one survey station', a => { a.survey = [a.survey[0]]; }, /survey: must have at least 2 items/],
    ['measured depths that do not increase', a => { a.survey[2].measured_depth_m = 400; }, /survey: measured depths must increase/],
    ['an inclination over 180 deg', a => { a.survey[1].inclination_deg = 190; }, /inclination_deg: must be at most 180/],
    ['a dogleg of 180 deg', a => { a.survey = [a.survey[0], { measured_depth_m: 100, inclination_deg: 180, azimuth_deg: 0 }]; }, /dogleg of 180 degrees between stations 0 and 1/],
    ['a zero course length', a => { a.dls_course_length_m = 0; }, /dls_course_length_m: must be greater than 0/],
    ['a station without azimuth', a => { delete a.survey[1].azimuth_deg; }, /azimuth_deg: field required/],
    ['a field the engine does not take', a => { a.magnetic_declination_deg = 2; }, /unknown field/],
  ],
  overflowFields: ['dls_course_length_m', 'vertical_section_azimuth_deg'],
  // No code clause is applied: a published method (USGS WRI 83-4275), named in references.
  uncited: true,
};
