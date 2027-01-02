'use strict';

// Property spec for development_type_compare; the format is in _helpers.js.
const { uniform } = require('./_helpers');

// An invented case: one year of investment, then five producing years.
const invented = (r, label) => ({
  label,
  production_mmbbl: [0, ...Array.from({ length: 5 }, () => uniform(r, 0.2, 5))],
  uptime: uniform(r, 0.8, 1),
  host_capex_usd_million: [uniform(r, 10, 300), 0, 0, 0, 0, 0],
  subsea_capex_usd_million: [uniform(r, 0, 150), 0, 0, 0, 0, 0],
  wells_capex_usd_million: [uniform(r, 10, 100), 0, 0, 0, 0, 0],
  opex_usd_million: [0, ...Array.from({ length: 5 }, () => uniform(r, 5, 40))],
  interventions_per_year: [0, ...Array.from({ length: 5 }, () => uniform(r, 0, 2))],
  intervention_cost_usd_million: uniform(r, 0, 5),
  abandonment_usd_million: [0, 0, 0, 0, 0, uniform(r, 0, 50)],
});

module.exports = {
  cases: r => ({
    cases: [invented(r, 'A'), invented(r, 'B')],
    price_usd_per_bbl: uniform(r, 30, 120),
    tax_rate_percent: uniform(r, 0, 50),
    expensed_fraction: uniform(r, 0, 1),
    amortisation_years: 5,
    discount_rate_percent: uniform(r, 0, 25),
  }),
  // A higher price raises the value of every case that produces.
  dirs: { price_usd_per_bbl: ['+cases.0.npv_usd_million'] },
};
