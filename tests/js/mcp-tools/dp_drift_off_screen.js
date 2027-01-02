'use strict';

// Refused inputs and overflow fields for dp_drift_off_screen (read by tests/js/mcp-server.test.js, mcp-limits.test.js
// and mcp-unit-check.test.js). The status is a screening state, not a code verdict, so there are no limitCases.

module.exports = {
  badInputs: [
    ['no effective mass: none defaults', a => { delete a.m_eff_kg; }, /m_eff_kg: field required/],
    ['a zero environmental force', a => { a.f_env_n = 0; }, /f_env_n: must be greater than 0/],
    ['a negative watch circle', a => { a.r_watch_m = -1; }, /r_watch_m: must be at least 0/],
    ['a thrust efficiency above 1', a => { a.thrust_efficiency_frac = 1.5; }, /thrust_efficiency_frac: must be at most 1/],
    ['a force as text', a => { a.f_env_n = 'about 36 kN'; }, /f_env_n: must be a number/],
    ['a field the engine does not take', a => { a.water_depth_m = 1500; }, /unknown field/],
  ],
  overflowFields: ['f_env_n', 'm_eff_kg'],
  // No code clause is applied: constant-acceleration kinematics with the caller's limit and force.
  uncited: true,
};
