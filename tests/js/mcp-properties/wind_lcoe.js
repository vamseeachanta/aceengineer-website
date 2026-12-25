'use strict';

// Property spec for wind_lcoe; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  cases: r => ({ capex_usd_per_kw: uniform(r, 1000, 6000), opex_usd_per_kw_yr: uniform(r, 30, 200), net_energy_mwh_per_mw_yr: uniform(r, 2000, 5000), fixed_charge_rate_percent: uniform(r, 4, 12) }),
  dirs: {
    capex_usd_per_kw: ['+lcoe_usd_per_mwh'], opex_usd_per_kw_yr: ['+lcoe_usd_per_mwh'],
    net_energy_mwh_per_mw_yr: ['-lcoe_usd_per_mwh'], fixed_charge_rate_percent: ['+lcoe_usd_per_mwh'],
  },
  scale: [
    { by: { capex_usd_per_kw: 2, opex_usd_per_kw_yr: 2 }, expect: { lcoe_usd_per_mwh: 2 } },
    { by: { net_energy_mwh_per_mw_yr: 0.5 }, expect: { lcoe_usd_per_mwh: 2 } },
  ],
};
