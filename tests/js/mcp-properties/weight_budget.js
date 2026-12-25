'use strict';

// Property spec for weight_budget; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Invented SFI budgets of 3 to 12 items with growth allowances below 20 % and 0.5 m.
  cases: r => {
    const n = 3 + Math.floor(r() * 10);
    const allowance = () => ({ weight_fraction: uniform(r, 0, 0.2), vcg_allowance_m: uniform(r, 0, 0.5) });
    return {
      scheme: 'SFI',
      items: Array.from({ length: n }, (_, i) => ({
        id: `item ${i}`,
        group: pick(r, ['1', '21', '2.6', '41', '5', '61', '7', '81']),
        status: pick(r, ['estimated', 'calculated', 'weighed']),
        item_mass_t: uniform(r, 1, 5000),
        vcg_m: uniform(r, 0, 60),
        lcg_m: uniform(r, -50, 50),
        tcg_m: uniform(r, -20, 20),
      })),
      growth: { estimated: allowance(), calculated: allowance(), weighed: allowance() },
      displacement_t: uniform(r, 1000, 60000),
    };
  },
  // A larger displacement leaves a larger margin.
  dirs: {
    displacement_t: ['+displacement_margin_t'],
  },
  // Every mass doubled doubles the total weight and keeps the centres.
  paths: [
    args => ({
      args: { ...args, items: args.items.map(i => ({ ...i, item_mass_t: i.item_mass_t * 2 })), displacement_t: args.displacement_t * 2 },
      check: (a, b) => Math.abs(b.margined_weight_t / a.margined_weight_t - 2) < 1e-12
        && Math.abs(b.vcg_m - a.vcg_m) <= 1e-9 * Math.max(1, Math.abs(a.vcg_m))
        && Math.abs(b.lcg_m - a.lcg_m) <= 1e-9 * Math.max(1, Math.abs(a.lcg_m)),
    }),
  ],
};
