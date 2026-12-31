'use strict';

// Property spec for rainflow_cycle_count; the format is in _helpers.js.
const { uniform, pick, close } = require('./_helpers');

module.exports = {
  // Invented histories: 5 to 200 values between -300 and 300 MPa, bins of 1 to 50 MPa.
  cases: r => ({
    stress_history_mpa: Array.from({ length: 5 + Math.floor(r() * 196) }, () => uniform(r, -300, 300)),
    bin_width_mpa: pick(r, [1, 5, 10, 25, 50]),
  }),
  dirs: {},
  paths: [
    // Rainflow counting is linear in the stress: twice the history and the bin width give twice every range and
    // mean, the same counts and the same histogram counts.
    args => ({
      args: { stress_history_mpa: args.stress_history_mpa.map(s => 2 * s), bin_width_mpa: 2 * args.bin_width_mpa },
      check: (a, b) => a.cycles.length === b.cycles.length && a.total_cycles === b.total_cycles
        && a.cycles.every((c, k) => close(2 * c.stress_range_mpa, b.cycles[k].stress_range_mpa)
          && close(2 * c.mean_stress_mpa, b.cycles[k].mean_stress_mpa) && c.count === b.cycles[k].count),
    }),
    // A constant offset moves every mean and leaves every range and count.
    args => ({
      args: { ...args, stress_history_mpa: args.stress_history_mpa.map(s => s + 100) },
      check: (a, b) => a.cycles.every((c, k) => c.count === b.cycles[k].count
        && close(c.stress_range_mpa, b.cycles[k].stress_range_mpa, 1e-9)
        && close(c.mean_stress_mpa + 100, b.cycles[k].mean_stress_mpa, 1e-9)),
    }),
  ],
};
