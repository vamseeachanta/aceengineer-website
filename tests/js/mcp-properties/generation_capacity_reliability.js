'use strict';

// Property spec for generation_capacity_reliability; the format is in _helpers.js.
const { uniform, logUniform, pick, notBelow, notAbove, close } = require('./_helpers');

module.exports = {
  // Invented plants: 2 to 8 units of one or two sizes (the table stays small), outage rates 0.005 to 0.2.
  cases: r => {
    const n = 2 + Math.floor(r() * 7);
    const sizes = [uniform(r, 1, 60), uniform(r, 1, 60)];
    const unit_ratings_mw = Array.from({ length: n }, () => pick(r, sizes));
    const forced_outage_rates = unit_ratings_mw.map(() => logUniform(r, 0.005, 0.2));
    const installed = unit_ratings_mw.reduce((s, c) => s + c, 0);
    return { unit_ratings_mw, forced_outage_rates, load_mw: installed * uniform(r, 0.2, 1.1), n_plus_k: Math.floor(r() * Math.min(3, n)) };
  },
  paths: [
    // A higher load cannot lower the LOLP.
    args => ({
      args: { ...args, load_mw: args.load_mw * 1.15 },
      check: (a, b) => notBelow(b.loss_of_load_probability, a.loss_of_load_probability),
    }),
    // A higher outage rate on any unit cannot lower the LOLP or raise the expected capacity.
    args => ({
      args: { ...args, forced_outage_rates: args.forced_outage_rates.map(q => Math.min(1, q * 1.15)) },
      check: (a, b) => notBelow(b.loss_of_load_probability, a.loss_of_load_probability)
        && notAbove(b.expected_available_capacity_mw, a.expected_available_capacity_mw),
    }),
    // Ratings and load scaled together keep the probabilities; capacities scale.
    args => ({
      args: { ...args, unit_ratings_mw: args.unit_ratings_mw.map(c => c * 2), load_mw: args.load_mw * 2 },
      check: (a, b) => close(b.loss_of_load_probability, a.loss_of_load_probability, 1e-9)
        && close(b.installed_capacity_mw, 2 * a.installed_capacity_mw),
    }),
    // The table probabilities sum to 1 and the cumulative column starts at 1.
    args => ({
      args,
      check: (a, b) => close(b.capacity_outage_table.reduce((s, row) => s + row.probability, 0), 1, 1e-12)
        && close(b.capacity_outage_table[0].cumulative_probability, 1, 1e-12),
    }),
  ],
};
