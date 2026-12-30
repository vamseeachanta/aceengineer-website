'use strict';

// Property spec for carbon_breakeven_price; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented fields: one year of investment, then six earning and emitting years.
  cases: r => ({
    net_cash_flows: [-uniform(r, 500, 2000), ...Array.from({ length: 6 }, () => uniform(r, 100, 600))],
    emissions_tco2: [0, ...Array.from({ length: 6 }, () => uniform(r, 1, 10))],
    discount_rate_percent: uniform(r, 0, 25),
    carbon_prices: [uniform(r, 0, 50), uniform(r, 50, 200)],
  }),
  // A higher discount rate lowers the value of an invest-then-earn field before any carbon price.
  dirs: { discount_rate_percent: ['-npv_at_zero_carbon_price'] },
};
