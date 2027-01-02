'use strict';

// Refused inputs and overflow fields for chilled_water_plant_screen (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing main', a => { delete a.main; }, /main: field required/],
    ['return at supply', a => { a.return_c = a.supply_c; }, /return_c: must be above supply_c/],
    ['return off the NIST rows', a => { a.return_c = 16; }, /return_c: must be at most 15/],
    ['unknown redundancy', a => { a.redundancy = 'N+2'; }, /redundancy: must be one of/],
    ['both friction bases', a => { a.main.roughness_m = 4.6e-5; }, /main: give one of roughness_m or friction_factor/],
    ['no friction basis', a => { delete a.main.friction_factor; }, /main: give one of roughness_m or friction_factor/],
    ['roughness beyond Colebrook-White', a => { delete a.main.friction_factor; a.main.roughness_m = 0.01; a.candidate_bores_m = [0.05]; },
      /main.roughness_m: must be below 0.1 times the smallest candidate bore/],
    ['efficiency above 1', a => { a.pump_efficiency = 1.5; }, /pump_efficiency: must be at most 1/],
    ['branch without its share', a => { a.branch = { length_m: 50, friction_factor: 0.02, minor_loss_k: 0 }; }, /branch_flow_fraction: give it with branch/],
    ['branch share above 1', a => { a.branch = { length_m: 50, friction_factor: 0.02, minor_loss_k: 0 }; a.branch_flow_fraction = 1.5; }, /branch_flow_fraction: must be at most 1/],
    ['no bores', a => { a.candidate_bores_m = []; }, /candidate_bores_m: must have at least 1 items/],
    ['velocity limit above 10 m/s', a => { a.velocity_limit_m_s = SENTINEL; }, /velocity_limit_m_s: must be at most 10/],
  ],
  overflowFields: ['it_load_kw', 'fixed_head_m'],
};
