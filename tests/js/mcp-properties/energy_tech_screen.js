'use strict';

// Property spec for energy_tech_screen; the format is in _helpers.js.
const { uniform, logUniform, notBelow, notAbove, close } = require('./_helpers');

module.exports = {
  // Invented plants: capacity factor 0.1 to 0.95, capex 300 to 8000 USD/kW, WACC 0 to 0.15, life 5 to 50 years.
  cases: r => ({
    technology: 'invented plant',
    capacity_factor: uniform(r, 0.1, 0.95),
    capex_usd_per_kw: logUniform(r, 300, 8000),
    fixed_om_usd_per_kw_yr: uniform(r, 0, 200),
    variable_om_usd_per_mwh: uniform(r, 0, 10),
    fuel_usd_per_mwh: r() < 0.5 ? 0 : uniform(r, 5, 80),
    wacc: r() < 0.1 ? 0 : uniform(r, 0.01, 0.15),
    life_years: uniform(r, 5, 50),
  }),
  paths: [
    // A higher capacity factor cannot raise the levelised cost.
    args => ({
      args: { ...args, capacity_factor: Math.min(1, args.capacity_factor * 1.05) },
      check: (a, b) => notAbove(b.lcoe_usd_per_mwh, a.lcoe_usd_per_mwh),
    }),
    // A higher cost of capital cannot lower the capital recovery factor or the levelised cost.
    args => ({
      args: { ...args, wacc: args.wacc + 0.01 },
      check: (a, b) => notBelow(b.capital_recovery_factor, a.capital_recovery_factor) && notBelow(b.lcoe_usd_per_mwh, a.lcoe_usd_per_mwh),
    }),
    // The four parts sum to the levelised cost, and fuel adds one for one.
    args => ({
      args: { ...args, fuel_usd_per_mwh: args.fuel_usd_per_mwh + 10 },
      check: (a, b) => close(b.lcoe_usd_per_mwh, a.lcoe_usd_per_mwh + 10, 1e-12)
        && close(Object.values(b.components_usd_per_mwh).reduce((s, x) => s + x, 0), b.lcoe_usd_per_mwh, 1e-12),
    }),
  ],
};
