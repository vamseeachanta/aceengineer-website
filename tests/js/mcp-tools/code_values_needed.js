'use strict';

// Refused inputs for code_values_needed (read by tests/js/mcp-server.test.js).
module.exports = {
  badInputs: [
    ['no calculation', a => { delete a.calculation; }, /calculation: field required/],
    ['a calculation without code values', a => { a.calculation = 'pipe_burst'; }, /calculation: must be one of/],
    ['an input of another calculation', a => { a.safety_class = 'low'; }, /safety_class: not an input of this calculation; it takes detail_class and environment/],
    ['unknown detail class', a => { a.detail_class = 'T'; }, /detail_class: must be one of/],
    ['text of a document', a => { a.text = 'a page of the code'; }, /unknown field/],
  ],
};
