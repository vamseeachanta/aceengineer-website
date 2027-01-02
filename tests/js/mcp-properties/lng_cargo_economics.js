'use strict';

// Property spec for lng_cargo_economics; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  cases: r => ({
    capacity_mtpa: uniform(r, 1, 20), utilisation: uniform(r, 0.7, 1.1), mmbtu_per_t: uniform(r, 50, 54),
    capex_usd: logUniform(r, 1e9, 3e10), fuel_share: uniform(r, 0.05, 0.2), om_usd_per_mmbtu: uniform(r, 0.3, 1.5),
    contracted_share: uniform(r, 0.5, 1), term_years: 20, discount_rate: uniform(r, 0.04, 0.12),
    hh_usd_per_mmbtu: uniform(r, 2, 8), hh_slope: uniform(r, 1.1, 1.2), fee_usd_per_mmbtu: uniform(r, 2, 4),
    cargo_m3: uniform(r, 125000, 180000), fill: uniform(r, 0.9, 1), density_kg_m3: uniform(r, 430, 470),
    charter_usd_per_d: uniform(r, 20000, 150000), boil_off_per_d: uniform(r, 0.0005, 0.0015),
    one_way_days: uniform(r, 5, 50), port_canal_usd: uniform(r, 1e5, 1e6), des_price_usd_per_mmbtu: uniform(r, 6, 15),
  }),
  dirs: {
    capacity_mtpa: ['+annual_mmbtu', '+cargoes_per_year'],
    hh_usd_per_mmbtu: ['+operating_cost.fuel_usd_per_mmbtu', '+sales.fob_usd_per_mmbtu', '+route.delivered_cost_usd_per_mmbtu'],
    charter_usd_per_d: ['+route.shipping_usd_per_mmbtu', '-route.margin_usd_per_mmbtu'],
    one_way_days: ['+route.shipping_usd_per_mmbtu', '-route.delivered_mmbtu'],
    des_price_usd_per_mmbtu: ['+route.margin_usd_per_mmbtu'],
    fee_usd_per_mmbtu: ['+payback.annual_cash_usd'],
    capex_usd: ['+breakeven.simple_fee_usd_per_mmbtu', '+breakeven.discounted_fee_usd_per_mmbtu'],
  },
  scale: [
    { by: { capacity_mtpa: 2 }, expect: { annual_mmbtu: 2, cargoes_per_year: 2 } },
    { by: { cargo_m3: 2 }, expect: { cargo_loaded_mmbtu: 2 } },
  ],
};
