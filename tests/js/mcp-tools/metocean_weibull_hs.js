'use strict';

// Refused inputs for metocean_weibull_hs (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing samples', a => { delete a.hs_m; }, /hs_m: field required/],
    ['missing n_params', a => { delete a.n_params; }, /n_params: field required/],
    ['fewer than 30 samples', a => { a.hs_m = a.hs_m.slice(0, 29); }, /hs_m: must have at least 30 items/],
    ['an Hs of 0', a => { a.hs_m[3] = 0; }, /hs_m\.3: must be greater than 0/],
    ['an Hs above range', a => { a.hs_m[0] = SENTINEL; }, /hs_m\.0/],
    ['n_params 4', a => { a.n_params = 4; }, /n_params: must be one of 2, 3/],
    ['a probability of 1', a => { a.exceedance_probabilities = [1]; }, /exceedance_probabilities\.0: must be less than 1/],
    ['a probability of 0', a => { a.exceedance_probabilities = [0]; }, /exceedance_probabilities\.0: must be greater than 0/],
    ['a field the tool does not take', a => { a.period_s = 8; }, /unknown field/],
  ],
  overflowFields: [],
  uncited: true,
};
