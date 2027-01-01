'use strict';

// Refused inputs and overflow fields for tug_beam_coefficients (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['draft deeper than the water', a => { a.water_depth_m = 4; }, /draft_m: must not exceed water_depth_m/],
    ['an unknown Table 4-5 row', a => { a.wind_yaw_row = 'ferry'; }, /wind_yaw_row: must be one of/],
    ['an unknown Table 4-10 hull', a => { a.current_hull = 'kcs'; }, /current_hull: must be one of/],
    ['no superstructure area', a => { delete a.super_area_m2; }, /super_area_m2: field required/],
    ['midship coefficient as a percentage', a => { a.midship_coef = 78; }, /midship_coef: must be at most 1/],
    ['zero displaced volume', a => { a.volume_m3 = 0; }, /volume_m3: must be greater than 0/],
    ['length as text', a => { a.lwl_m = 'about 124'; }, /lwl_m: must be a number/],
    ['a current speed is not an input', a => { a.cur_m_s = 1; }, /unknown field/],
  ],
  overflowFields: ['side_area_m2', 'volume_m3', 'lwl_m'],
};
