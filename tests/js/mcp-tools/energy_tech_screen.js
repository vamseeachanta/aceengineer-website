'use strict';

// Refused inputs and overflow fields for energy_tech_screen (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['a blank technology name', a => { a.technology = '   '; }, /technology: name the technology being screened/],
    ['a zero capacity factor', a => { a.capacity_factor = 0; }, /capacity_factor: must be greater than 0/],
    ['a capacity factor above 1', a => { a.capacity_factor = 1.2; }, /capacity_factor: must be at most 1/],
    ['a negative capital cost', a => { a.capex_usd_per_kw = -1; }, /capex_usd_per_kw: must be at least 0/],
    ['a readiness level of 10', a => { a.trl = 10; }, /trl: must be at most 9/],
    ['a one-value WACC range', a => { a.wacc_range = [0.05]; }, /wacc_range: must have at least 2 items/],
    ['a three-value capacity factor range', a => { a.capacity_factor_range = [0.2, 0.3, 0.5]; },
      /capacity_factor_range: give two values, low and high/],
  ],
  overflowFields: ['capex_usd_per_kw', 'fuel_usd_per_mwh'],
  // A cost screen: the method is the capital recovery factor, no code clause to cite.
  uncited: true,
};
