'use strict';

// Refused inputs, overflow fields and verdict cases for mattress_restraint_spacing (read by tests/js/mcp-server.test.js,
// mcp-limits.test.js and mcp-unit-check.test.js).

module.exports = {
  badInputs: [
    ['no safety factor: none defaults', a => { delete a.safety_factor; }, /safety_factor: field required/],
    ['a mattress with no weight', a => { a.mat_w_kn = 0; }, /mat_w_kn: must be greater than 0/],
    ['a negative line load', a => { a.line_h_n_per_m = -400; }, /line_h_n_per_m: must be at least 0/],
    ['a friction factor as a percentage', a => { a.line_mu = 50; }, /line_mu: must be at most 2/],
    ['a zero spacing', a => { a.spacing_m = 0; }, /spacing_m: must be greater than 0/],
    ['an umbilical line type', a => { a.line_type = 'umbilical'; }, /line_type/],
    ['weight as text', a => { a.line_w_n_per_m = 'about 500'; }, /line_w_n_per_m: must be a number/],
    ['a field the engine does not take', a => { a.mattress_count = 3; }, /unknown field/],
  ],
  overflowFields: ['line_h_n_per_m', 'mat_w_kn'],
  // Spacing s times the largest spacing (66.667 m for the example): pass at the limit, fail beyond it.
  limitCases: [
    ['largest mattress spacing', (s, tool) => ({ ...tool.example, spacing_m: s * 200 / 3 }), 'pass_fail', 'PASS', 'FAIL'],
  ],
  // The mattress weight given in N, not kN: a pass is withheld.
  unitSlips: [
    [{ mat_w_kn: 50000, spacing_m: 40 }, 'mat_w_kn', 'pass_fail', 'weight in N, not kN'],
  ],
  // No code clause is applied: statics with the caller's loads and factors.
  uncited: true,
};
