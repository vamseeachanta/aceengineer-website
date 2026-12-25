'use strict';

// Property spec for asset_class_value_anchor; the format is in _helpers.js.
const { uniform, notBelow, notAbove } = require('./_helpers');

const same = name => ({ name, basis: 'invented' });
const raised = (args, key) => ({ ...args, inputs: { ...args.inputs, [key]: args.inputs[key] * 1.15 } });

module.exports = {
  // Invented equity inputs: a higher CAPE is a larger price gap, and a larger gap lowers the return.
  cases: r => ({
    asset_class: 'equities',
    inputs: {
      cape: uniform(r, 10, 45),
      cape_long_run_mean: uniform(r, 12, 20),
      real_bond_yield: uniform(r, -0.01, 0.04),
      dividend_yield: uniform(r, 0.005, 0.05),
      real_earnings_growth: uniform(r, 0, 0.03),
    },
    horizon_years: 10,
    scenarios: [same('base'), same('higher_inflation'), same('policy_normalised')],
  }),
  paths: [
    args => ({ args: raised(args, 'cape'), check: (a, b) => notBelow(b.price_vs_anchor_pct, a.price_vs_anchor_pct) && notAbove(b.base_pct_per_yr, a.base_pct_per_yr) }),
    args => ({ args: raised(args, 'dividend_yield'), check: (a, b) => notBelow(b.base_pct_per_yr, a.base_pct_per_yr) }),
  ],
};
