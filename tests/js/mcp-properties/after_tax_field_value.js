'use strict';

// Property spec for after_tax_field_value; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented fields: one year of investment, then five producing years.
  cases: r => ({
    production_mmbbl: [0, ...Array.from({ length: 5 }, () => uniform(r, 0.2, 5))],
    price_usd_per_bbl: Array.from({ length: 6 }, () => uniform(r, 30, 120)),
    opex_usd_million: [0, ...Array.from({ length: 5 }, () => uniform(r, 5, 40))],
    capex_usd_million: [uniform(r, 50, 500), 0, 0, 0, 0, 0],
    abandonment_usd_million: [0, 0, 0, 0, 0, uniform(r, 0, 50)],
    tax_rate_percent: uniform(r, 0, 50),
    expensed_fraction: uniform(r, 0, 1),
    amortisation_years: 5,
    discount_rate_percent: uniform(r, 0, 25),
  }),
  // A higher discount rate lowers the value of an invest-then-earn field.
  dirs: { discount_rate_percent: ['-npv_usd_million'] },
};
