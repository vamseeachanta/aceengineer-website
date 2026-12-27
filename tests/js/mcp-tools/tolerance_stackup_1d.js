'use strict';

// Refused inputs and overflow fields for tolerance_stackup_1d (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['missing chain', a => { delete a.dimension_chain; }, /dimension_chain: field required/],
    ['empty chain', a => { a.dimension_chain = []; }, /dimension_chain/],
    ['direction 0', a => { a.dimension_chain[0].direction = 0; }, /direction: must be one of/],
    ['negative deviation', a => { a.dimension_chain[0].tol = -0.1; }, /tol: must be at least 0/],
    ['Monte Carlo is not offered', a => { a.method = 'monte_carlo'; }, /method: must be one of/],
    ['tol with plus and minus', a => { a.dimension_chain[0].plus = 0.1; a.dimension_chain[0].minus = 0.1; }, /give tol or plus and minus, not both/],
    ['plus without minus', a => { delete a.dimension_chain[0].tol; a.dimension_chain[0].plus = 0.1; }, /give tol, or both plus and minus/],
    ['upper spec below lower', a => { a.upper_spec = -1; }, /upper_spec must exceed lower_spec/],
  ],
  overflowFields: ['lower_spec', 'upper_spec'],
};
