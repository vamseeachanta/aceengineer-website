'use strict';

// Refused inputs and overflow fields for stress_joint_profile (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['taper end above the constant-wall length', a => { a.l1_m = 3.5; }, /l_m: must exceed l1_m/],
    ['a taper steeper than the monotonic limit', a => { a.taper_k_per_m = 0.01; }, /taper_k_per_m: must be at most/],
    ['a stress-joint wall thinner than the pipe', a => { a.wt_top_m = 0.015; }, /wt_top_m: must be at least wt_m/],
    ['no tension', a => { delete a.tension_kn; }, /tension_kn: field required/],
    ['rotation in radians above 30 deg would be degrees', a => { a.theta_deg = 45; }, /theta_deg: must be at most 30/],
    ['zero joint stiffness', a => { a.k_fj_knm_deg = 0; }, /k_fj_knm_deg: must be greater than 0/],
    ['diameter as text', a => { a.od_m = 'about 0.254'; }, /od_m: must be a number/],
    ['two step lengths', a => { a.steps_m = [0.025, 0.04]; }, /steps_m/],
    ['a non-linear table is not an input', a => { a.joint_table = []; }, /unknown field/],
  ],
  overflowFields: ['tension_kn', 'k_fj_knm_deg'],
  // Beam-column theory: no code clause to cite.
  uncited: true,
};
