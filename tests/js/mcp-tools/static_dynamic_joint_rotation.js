'use strict';

// Refused inputs and overflow fields for static_dynamic_joint_rotation (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['taper end above the constant-wall length', a => { a.l1_m = 3.5; }, /l_m: must exceed l1_m/],
    ['a table with one stiffness missing', a => { a.table_knm_deg = a.table_knm_deg.slice(1); },
      /table_knm_deg: must have one value per table_deg/],
    ['table rotations not ascending', a => { a.table_deg = [...a.table_deg].reverse(); },
      /table_deg: must be strictly ascending/],
    ['a dynamic rotation beyond the table', a => { a.theta_d_deg = 20; }, /outside the joint stiffness table/],
    ['no global joint stiffness', a => { delete a.k_0_knm_deg; }, /k_0_knm_deg: field required/],
    ['zero pre-run stiffness', a => { a.k_pre_knm_deg = 0; },
      /k_pre_knm_deg: must be greater than 0/],
    ['rotation as text', a => { a.theta_s_deg = 'about 5'; }, /theta_s_deg: must be a number/],
    ['a single-point table', a => { a.table_deg = [1]; a.table_knm_deg = [10]; }, /table_deg/],
  ],
  overflowFields: ['tension_kn', 'k_0_knm_deg'],
  // Series-spring correction and beam-column theory: no code clause to cite.
  uncited: true,
};
