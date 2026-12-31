'use strict';

// Refused inputs and overflow fields for tug_rom31_beam_coefficients (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['C_CT below the Table 4.2 deep-water value', a => { a.c_ct = 0.9; }, /c_ct: must be at least 1/],
    ['C_CT above the Table 4.2 range', a => { a.c_ct = 6.5; }, /c_ct: must be at most 6/],
    ['C_VF above the Table 4.1 range', a => { a.wind_form_factor = 1.4; }, /wind_form_factor: must be at most 1.3/],
    ['an unknown Table 4.1 superstructure row', a => { a.superstructure = 'midships'; }, /superstructure: must be one of/],
    ['an unknown loading', a => { a.loading = 'partial'; }, /loading: must be one of/],
    ['a negative friction coefficient', a => { a.friction_coef = -0.001; }, /friction_coef: must be at least 0/],
    ['no draft', a => { delete a.draft_m; }, /draft_m: field required/],
    ['length as text', a => { a.loa_m = 'about 135'; }, /loa_m: must be a number/],
    ['a wind speed is not an input', a => { a.wind_m_s = 20; }, /unknown field/],
  ],
  overflowFields: ['wind_area_m2', 'lpp_m', 'loa_m'],
};
