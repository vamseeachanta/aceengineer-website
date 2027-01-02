'use strict';

// Refused inputs and overflow fields for carbon_breakeven_price (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing emissions', a => { delete a.emissions_tco2; }, /emissions_tco2: field required/],
    ['missing prices', a => { delete a.carbon_prices; }, /carbon_prices: field required/],
    ['one cash flow', a => { a.net_cash_flows = [-1000]; }, /net_cash_flows: must have at least 2 items/],
    ['emissions of another length', a => { a.emissions_tco2 = [0, 1]; }, /emissions_tco2: give one value per year/],
    ['negative emissions', a => { a.emissions_tco2[1] = -1; }, /emissions_tco2\.1: must be at least 0/],
    ['rate of -100 %', a => { a.discount_rate_percent = -100; }, /discount_rate_percent: must be at least -99/],
    ['rate as a factor in thousands', a => { a.discount_rate_percent = SENTINEL; }, /discount_rate_percent: must be at most 1000/],
    ['search limit of zero', a => { a.search_upper_carbon_price = 0; }, /search_upper_carbon_price/],
  ],
  overflowFields: ['discount_rate_percent'],
  // NPV and its root in the carbon price are definitions with no code clause to cite.
  uncited: true,
};
