'use strict';

// Property spec for ppa_vs_grid_cost_screen; the format is in _helpers.js.
const { uniform, notBelow, notAbove, close } = require('./_helpers');

module.exports = {
  // Invented contracts: 1 to 30 years, -3 to 5 % escalation, 0 to 12 % rate, 1 to 48 hours of load and supply.
  cases: r => {
    const hours = 1 + Math.floor(r() * 48);
    return {
      contract_price_per_mwh: uniform(r, 10, 150),
      term_years: 1 + Math.floor(r() * 30),
      escalation_pct: uniform(r, -3, 5),
      load_shape_mwh: Array.from({ length: hours }, () => uniform(r, 0.5, 100)),
      region: 'invented region',
      carbon_free_shape_mwh: Array.from({ length: hours }, () => (r() < 0.3 ? 0 : uniform(r, 0, 150))),
      discount_rate: uniform(r, 0, 0.12),
      grid_price_per_mwh: uniform(r, 10, 150),
      emission_factor_t_per_mwh: uniform(r, 0, 1),
    };
  },
  paths: [
    // A higher escalation cannot lower the levelised contract price.
    args => ({
      args: { ...args, escalation_pct: args.escalation_pct + 1 },
      check: (a, b) => notBelow(b.levelised_contract_usd_per_mwh, a.levelised_contract_usd_per_mwh),
    }),
    // More carbon-free supply in every hour cannot lower the match, and the match stays at or below 100 %.
    args => ({
      args: { ...args, carbon_free_shape_mwh: args.carbon_free_shape_mwh.map(x => x * 1.2 + 1) },
      check: (a, b) => notBelow(b.match_pct, a.match_pct) && notAbove(b.match_pct, 100 + 1e-9),
    }),
    // Equal contract and grid terms give a zero premium.
    args => ({
      args: { ...args, grid_price_per_mwh: args.contract_price_per_mwh, grid_escalation_pct: args.escalation_pct },
      check: (a, b) => close(b.premium_over_grid_usd_per_mwh, 0, 1e-9),
    }),
  ],
};
