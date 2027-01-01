'use strict';

// Refused inputs and overflow fields for line_pressure_drop (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing flow', a => { delete a.flow_m3_h; }, /flow_m3_h: field required/],
    ['flow in m3/s field', a => { a.flow_m3_s = 0.1; }, /unknown field/],
    ['zero flow', a => { a.flow_m3_h = 0; }, /flow_m3_h: must be greater than 0/],
    ['bore above range', a => { a.inner_diameter_m = SENTINEL; }, /inner_diameter_m: must be at most 5/],
    ['negative roughness', a => { a.roughness_m = -0.001; }, /roughness_m: must be at least 0/],
    ['negative K', a => { a.minor_loss_k = -1; }, /minor_loss_k: must be at least 0/],
    ['zero velocity limit', a => { a.velocity_limit_m_s = 0; }, /velocity_limit_m_s: must be greater than 0/],
    ['text density', a => { a.density_kg_m3 = 'about 1025'; }, /density_kg_m3: must be a number/],
    ['roughness above 0.1 D', a => { a.inner_diameter_m = 0.02; a.roughness_m = 0.005; }, /roughness_m must be below 0.1 inner_diameter_m/],
  ],
  overflowFields: ['flow_m3_h', 'length_m'],
  unitSlips: [
    [{ flow_m3_h: 0.01 }, 'flow_m3_h', 'velocity_check_status', 'flow in m3/s'],
  ],
  limitCases: [
    ['velocity', (s, tool) => ({ ...tool.example, velocity_limit_m_s: (0.1 / (Math.PI * 0.2 ** 2 / 4)) / s }),
      'velocity_check_status', 'within', 'exceeds'],
  ],
  uncited: true,
};
