'use strict';

// Refused inputs and overflow fields for cad_feature_feasibility_check (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['missing process', a => { delete a.process; }, /process: field required/],
    ['unknown process', a => { a.process = 'casting'; }, /process: must be one of/],
    ['feature type outside the process', a => { a.features[0].type = 'draft'; }, /must be one of hole, flange, notch, tab for sheet_metal/],
    ['missing thickness', a => { delete a.features[1].thickness; }, /needs thickness/],
    ['zero diameter', a => { a.features[0].diameter = 0; }, /diameter: must be greater than 0/],
    ['empty feature list', a => { a.features = []; }, /features/],
  ],
  overflowFields: [],
};
