'use strict';

// Refused inputs and overflow fields for hs_persistence (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['a working limit where P_below rounds to 1', a => { a.lam_m = 0.5; a.h_t_m = 30; }, /P_below = F\(h_t\) is 1; the persistence model is singular/],
    ['a working limit far below the mean Hs', a => { a.h_t_m = 1e-5; }, /h_t_m: the working limit is too far below the mean Hs/],
    ['a shape below the range', a => { a.k = 0.4; }, /k: must be at least 0.5/],
    ['a negative x', a => { a.x = [-1]; }, /x\.0: must be at least 0/],
    ['an empty x list', a => { a.x = []; }, /x: /],
    ['a scale of zero', a => { a.lam_m = 0; }, /lam_m: must be greater than 0/],
    ['no working limit', a => { delete a.h_t_m; }, /h_t_m: field required/],
    ['a shape as text', a => { a.k = 'about 1.8'; }, /k: must be a number/],
    ['a histogram is not offered', a => { a.probabilities = [0.5, 0.5]; }, /unknown field/],
    ['scale above range', a => { a.lam_m = SENTINEL; }, /lam_m: must be at most 30/],
  ],
  overflowFields: ['lam_m', 'h_t_m'],
};
