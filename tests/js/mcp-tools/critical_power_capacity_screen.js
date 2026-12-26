'use strict';

// Refused inputs and overflow fields for critical_power_capacity_screen (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['2N with three paths', a => { a.topology = '2N'; a.path_ratings_kw = [1, 1, 1]; }, /2N takes exactly two path ratings/],
    ['block redundant with one block', a => { a.topology = 'block_redundant'; a.path_ratings_kw = [500]; },
      /block_redundant takes at least one active block and the reserve block/],
    ['maintenance on a single module', a => { a.topology = 'N'; a.path_ratings_kw = [500]; a.maintenance_mode = true; },
      /maintenance_mode: needs at least two/],
    ['a derating factor above 1', a => { a.derating_factors[0].factor = 1.2; }, /derating_factors\.0\.factor: must be at most 1/],
    ['a repeated derating name', a => { a.derating_factors.push({ name: 'ambient', factor: 0.9 }); }, /derating_factors: each name once/],
    ['an unknown topology', a => { a.topology = '3N'; }, /topology: must be one of/],
    ['no path ratings', a => { a.path_ratings_kw = []; }, /path_ratings_kw: must have at least 1 items/],
    ['an empty derating name', a => { a.derating_factors[0].name = ''; }, /derating_factors\.0\.name: must have at least 1 character/],
    ['a zero rating', a => { a.path_ratings_kw[0] = 0; }, /path_ratings_kw\.0: must be greater than 0/],
  ],
  overflowFields: ['design_it_load_kw'],
};
