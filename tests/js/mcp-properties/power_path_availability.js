'use strict';

// Property spec for power_path_availability; the format is in _helpers.js.
const { uniform, notBelow, notAbove, close } = require('./_helpers');

module.exports = {
  // Invented installations: two to six units of 200 to 2000 kW, outage rates 0 to 0.1, load 20 to 95 % of installed.
  cases: r => {
    const count = 2 + Math.floor(r() * 5);
    const unit_ratings_kw = Array.from({ length: count }, () => uniform(r, 200, 2000));
    const total = unit_ratings_kw.reduce((s, x) => s + x, 0);
    return {
      unit_ratings_kw,
      forced_outage_rates: unit_ratings_kw.map(() => uniform(r, 0, 0.1)),
      load_kw: uniform(r, 0.2, 0.95) * total,
    };
  },
  paths: [
    // A larger load cannot lower the loss-of-load probability.
    args => ({
      args: { ...args, load_kw: args.load_kw * 1.1 },
      check: (a, b) => notBelow(b.loss_of_load_probability, a.loss_of_load_probability),
    }),
    // Higher outage rates cannot raise the availability.
    args => ({
      args: { ...args, forced_outage_rates: args.forced_outage_rates.map(q => Math.min(1, q * 1.5)) },
      check: (a, b) => notAbove(b.availability, a.availability),
    }),
    // Load and ratings scaled together keep every probability.
    args => ({
      args: { ...args, load_kw: args.load_kw * 2, unit_ratings_kw: args.unit_ratings_kw.map(x => x * 2) },
      check: (a, b) => close(b.loss_of_load_probability, a.loss_of_load_probability, 1e-12)
        && close(b.installed_kw, 2 * a.installed_kw, 1e-12)
        && b.units_required_n === a.units_required_n,
    }),
  ],
};
