'use strict';

// Refused inputs and overflow fields for mudmat_bearing_capacity (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing load', a => { delete a.vertical_load_kn; }, /vertical_load_kn: field required/],
    ['safety factor', a => { a.factor_of_safety = 2; }, /unknown field/],
    ['width above length', a => { a.width_b_m = 9; }, /width_b_m must be at most length_l_m/],
    ['uplift', a => { a.vertical_load_kn = -10; }, /vertical_load_kn: must be greater than 0/],
    ['negative horizontal load', a => { a.horizontal_load_kn = -1; }, /horizontal_load_kn: must be at least 0/],
    ['unknown condition', a => { a.condition = 'partially drained'; }, /condition: must be one of/],
    ['unknown axis', a => { a.eccentricity_axis = 'X'; }, /eccentricity_axis: must be one of/],
    ['undrained without strength', a => { delete a.undrained_shear_strength_kpa; }, /undrained_shear_strength_kpa is required when condition is undrained/],
    ['friction angle in undrained soil', a => { a.friction_angle_deg = 30; }, /friction_angle_deg applies only when condition is drained/],
    ['drained without friction angle', a => { a.condition = 'drained'; delete a.undrained_shear_strength_kpa; }, /friction_angle_deg is required when condition is drained/],
    ['shear strength in drained soil', a => { a.condition = 'drained'; a.friction_angle_deg = 30; }, /undrained_shear_strength_kpa applies only when condition is undrained/],
    ['base rougher than the soil', a => {
      delete a.undrained_shear_strength_kpa;
      Object.assign(a, { condition: 'drained', friction_angle_deg: 30, interface_friction_angle_deg: 35 });
    }, /interface_friction_angle_deg must be at most friction_angle_deg/],
    ['overturning moment', a => { a.moment_knm = 1600; }, /load eccentricity.*overturns/],
    ['strength in pascals', a => { a.undrained_shear_strength_kpa = SENTINEL; }, /undrained_shear_strength_kpa: must be at most 1000/],
    ['text width', a => { a.width_b_m = 'about 4'; }, /width_b_m: must be a number/],
  ],
  overflowFields: ['vertical_load_kn'],
};
