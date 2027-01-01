'use strict';

// Refused inputs and overflow fields for pipe_embedment (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['no drainage', a => { delete a.drainage; }, /drainage: field required/],
    ['partial drainage', a => { a.drainage = 'partial'; }, /drainage/],
    ['undrained without the mudline strength', a => { delete a.su_mudline_kpa; }, /undrained embedment needs su_mudline_kpa/],
    ['friction angle on clay', a => { a.friction_angle_deg = 30; }, /friction_angle_deg is not used for undrained embedment/],
    ['lay tension without bending stiffness', a => { delete a.bending_stiffness_knm2; }, /needs both bending_stiffness_knm2 and lay_tension_kn/],
    ['diameter in millimetres', a => { a.diameter_m = 500; }, /diameter_m: must be at most 2/],
    ['weight as text', a => { a.submerged_weight_kn_per_m = 'about 2'; }, /submerged_weight_kn_per_m: must be a number/],
    ['zero weight', a => { a.submerged_weight_kn_per_m = 0; }, /submerged_weight_kn_per_m: must be greater than 0/],
    ['strength above range', a => { a.su_mudline_kpa = SENTINEL; }, /su_mudline_kpa: must be at most 200/],
    ['weight beyond the method limit', a => { a.submerged_weight_kn_per_m = 50; delete a.bending_stiffness_knm2; delete a.lay_tension_kn; },
      /embedment not established/],
    ['lay tension below the minimum', a => { a.lay_tension_kn = 100; }, /not above the minimum 102\.6 kN/],
    ['a method 1 roughness is not offered', a => { a.roughness = 0.5; }, /unknown field/],
  ],
  overflowFields: ['submerged_weight_kn_per_m', 'su_mudline_kpa', 'lay_tension_kn'],
};
