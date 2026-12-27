'use strict';

// Refused inputs and overflow fields for generation_capacity_reliability (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['ratings and outage rates of different length', a => { a.forced_outage_rates = [0.02]; },
      /forced_outage_rates: give one forced outage rate per unit \(2\)/],
    ['k as large as the unit count', a => { a.n_plus_k = 2; }, /n_plus_k: must be smaller than the number of units \(2\)/],
    ['an outage rate above 1', a => { a.forced_outage_rates[0] = 1.5; }, /forced_outage_rates\.0: must be at most 1/],
    ['a zero rating', a => { a.unit_ratings_mw[0] = 0; }, /unit_ratings_mw\.0: must be greater than 0/],
    ['no units', a => { a.unit_ratings_mw = []; a.forced_outage_rates = []; }, /unit_ratings_mw: must have at least 1 items/],
    ['too many outage states', a => {
      a.unit_ratings_mw = Array.from({ length: 10 }, (_, i) => 2 ** i);
      a.forced_outage_rates = a.unit_ratings_mw.map(() => 0.01);
    }, /capacity outage table would have more than 512 rows/],
  ],
  overflowFields: ['load_mw'],
};
