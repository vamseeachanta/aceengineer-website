'use strict';

// Refused inputs and overflow fields for package_warpage_screen (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['one layer', a => { a.layer_cte_ppm_per_k = [3]; a.layer_moduli_gpa = [100]; a.layer_thicknesses_mm = [0.5]; },
      /layer_cte_ppm_per_k: must have at least 2 items/],
    ['moduli of another length', a => { a.layer_moduli_gpa = [100, 100, 100]; },
      /layer_moduli_gpa: must be a list of 2 values, one per layer_cte_ppm_per_k entry/],
    ['thicknesses of another length', a => { a.layer_thicknesses_mm = [0.5]; }, /layer_thicknesses_mm: must have at least 2 items/],
    ['a zero thickness', a => { a.layer_thicknesses_mm = [0, 0.5]; }, /layer_thicknesses_mm\.0: must be greater than 0/],
    ['a one-value die', a => { a.die_dims_mm = [10]; }, /die_dims_mm: must have at least 2 items/],
    ['a zero limit', a => { a.warpage_limit_um = 0; }, /warpage_limit_um: must be greater than 0/],
    ['curvature too large for the span', a => { a.layer_thicknesses_mm = [0.001, 0.001]; a.reflow_delta_t_c = -1e5; },
      /the span exceeds the arc diameter/],
  ],
  overflowFields: ['reflow_delta_t_c'],
};
