'use strict';

// Refused inputs and overflow fields for seabed_penetration_resistance (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['no penetration', a => { delete a.pipe_penetration_m; }, /pipe_penetration_m: field required/],
    ['negative penetration', a => { a.pipe_penetration_m = -0.01; }, /pipe_penetration_m: must be at least 0/],
    ['diameter in millimetres', a => { a.contact_diameter_m = 500; }, /contact_diameter_m: must be at most 2/],
    ['strength as text', a => { a.su_mudline_kpa = 'about 1'; }, /su_mudline_kpa: must be a number/],
    ['zero strength profile', a => { a.su_mudline_kpa = 0; a.su_gradient_kpa_per_m = 0; }, /cannot both be 0/],
    ['zero Kmax', a => { a.k_max = 0; }, /k_max: must be greater than 0/],
    ['strength above range', a => { a.su_mudline_kpa = SENTINEL; }, /su_mudline_kpa: must be at most 200/],
    ['an uplift mode is not offered', a => { a.mode = 'uplift'; }, /unknown field/],
  ],
  overflowFields: ['su_mudline_kpa', 'su_gradient_kpa_per_m', 'k_max'],
};
