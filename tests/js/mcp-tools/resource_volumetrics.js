'use strict';

// Refused inputs and overflow fields for resource_volumetrics (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['no area', a => { delete a.area_acres; }, /area_acres: field required/],
    ['porosity in percent', a => { a.porosity = [15, 20, 25]; }, /porosity\.0: must be at most 1/],
    ['a zero formation volume factor', a => { a.oil_fvf_rb_per_stb = [0]; }, /oil_fvf_rb_per_stb\.0: must be greater than 0/],
    ['four values for a range', a => { a.net_pay_ft = [30, 40, 50, 60]; }, /net_pay_ft: must have at most 3 items/],
    ['an empty range', a => { a.recovery_factor = []; }, /recovery_factor: must have at least 1 items/],
    ['a high value below the low', a => { a.recovery_factor = [0.4, 0.2]; }, /recovery_factor: low must not exceed high/],
    ['a most likely value outside the range', a => { a.area_acres = [800, 2000, 1500]; }, /area_acres: low, most likely and high must be in order/],
    ['draws in the tens of thousands', a => { a.draws = 50000; }, /draws: must be at most 20000/],
    ['a field the engine does not take', a => { a.gas_in_place = [1]; }, /unknown field/],
  ],
  overflowFields: [],
  // A textbook relation (AAPG Wiki volumetric estimation), named in references; no code clause to cite.
  uncited: true,
};
