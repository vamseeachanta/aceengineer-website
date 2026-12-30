'use strict';

// Refused inputs and overflow fields for package_warpage_screen (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['one layer', a => { a.stack_layers = a.stack_layers.slice(0, 1); }, /stack_layers: must have at least 2 items/],
    ['a zero thickness', a => { a.stack_layers[0].thickness_mm = 0; }, /stack_layers\.0\.thickness_mm: must be greater than 0/],
    ['a zero modulus', a => { a.stack_layers[1].modulus_gpa = 0; }, /stack_layers\.1\.modulus_gpa: must be greater than 0/],
    ['one die dimension', a => { a.die_dims_mm = [10]; }, /die_dims_mm: must have at least 2 items/],
    ['a zero limit', a => { a.warpage_limit_um = 0; }, /warpage_limit_um: must be greater than 0/],
    ['curvature too large for a sagitta', a => { a.reflow_delta_t_c = -2e5; a.stack_layers.forEach(x => { x.thickness_mm = 0.01; }); },
      /stack_layers: the span must be below the arc diameter/],
  ],
  overflowFields: ['reflow_delta_t_c'],
};
