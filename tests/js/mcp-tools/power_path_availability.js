'use strict';

// Refused inputs and overflow fields for power_path_availability (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['fewer outage rates than ratings', a => { a.forced_outage_rates = [0.02, 0.02]; },
      /forced_outage_rates: give one forced outage rate per unit rating/],
    ['an outage rate above 1', a => { a.forced_outage_rates[0] = 1.5; }, /forced_outage_rates\.0: must be at most 1/],
    ['a negative outage rate', a => { a.forced_outage_rates[0] = -0.1; }, /forced_outage_rates\.0: must be at least 0/],
    ['a zero rating', a => { a.unit_ratings_kw[0] = 0; }, /unit_ratings_kw\.0: must be greater than 0/],
    ['no units', a => { a.unit_ratings_kw = []; a.forced_outage_rates = []; }, /unit_ratings_kw: must have at least 1 items/],
    ['a fractional k', a => { a.n_plus_k = 1.5; }, /n_plus_k: must be a whole number/],
    ['too many distinct outages', a => {
      a.unit_ratings_kw = Array.from({ length: 12 }, (_, i) => 100 * 2 ** (i / 12));
      a.forced_outage_rates = a.unit_ratings_kw.map(() => 0.02);
    }, /unit_ratings_kw: these 12 ratings give more than 1000 distinct capacity outages/],
  ],
  overflowFields: ['load_kw'],
};
