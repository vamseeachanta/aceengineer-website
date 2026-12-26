'use strict';

// Refused inputs and overflow fields for ppa_vs_grid_cost_screen (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['shapes of different length', a => { a.carbon_free_shape_mwh = [1, 2]; },
      /carbon_free_shape_mwh: give one value per hour of load_shape_mwh \(4\)/],
    ['a zero load', a => { a.load_shape_mwh = [0, 0, 0, 0]; }, /load_shape_mwh: must have a total above zero/],
    ['a blank region', a => { a.region = ' '; }, /region: must be non-empty text/],
    ['a part-year term', a => { a.term_years = 2.5; }, /term_years: must be a whole number|term_years: must be an integer/],
    ['escalation of -100 %', a => { a.escalation_pct = -100; }, /escalation_pct: must be greater than -100/],
    ['a negative hourly load', a => { a.load_shape_mwh[0] = -1; }, /load_shape_mwh\.0: must be at least 0/],
  ],
  overflowFields: ['contract_price_per_mwh', 'grid_price_per_mwh'],
  // A cost screen: the method is a levelised price, no code clause to cite.
  uncited: true,
};
