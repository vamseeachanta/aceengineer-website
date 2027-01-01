'use strict';

// Property spec for critical_power_capacity_screen; the format is in _helpers.js.
const { uniform, pick, notBelow, notAbove, close } = require('./_helpers');

module.exports = {
  // Invented topologies: two to six modules, two 2N paths or three to five blocks, with one derating factor.
  cases: r => {
    const topology = pick(r, ['N', 'N+1', 'N+2', '2N', 'block_redundant']);
    const count = topology === '2N' ? 2 : 2 + Math.floor(r() * 4);
    const path_ratings_kw = Array.from({ length: count }, () => uniform(r, 200, 2000));
    const total = path_ratings_kw.reduce((s, x) => s + x, 0);
    return {
      design_it_load_kw: uniform(r, 0.2, 0.9) * (topology === '2N' ? Math.min(...path_ratings_kw) * 1.5 : total),
      topology,
      path_ratings_kw,
      derating_factors: [{ name: 'ambient', factor: uniform(r, 0.8, 1) }],
      maintenance_mode: r() < 0.3,
    };
  },
  paths: [
    // A larger load cannot reduce the worst single-failure shortfall.
    args => ({
      args: { ...args, design_it_load_kw: args.design_it_load_kw * 1.1 },
      check: (a, b) => notBelow(b.worst_single_failure.shortfall_kw, a.worst_single_failure.shortfall_kw),
    }),
    // A milder derating (factor nearer 1) cannot increase it.
    args => ({
      args: { ...args, derating_factors: [{ name: 'ambient', factor: Math.min(1, args.derating_factors[0].factor * 1.05) }] },
      check: (a, b) => notAbove(b.worst_single_failure.shortfall_kw, a.worst_single_failure.shortfall_kw),
    }),
    // Load and ratings scaled together scale every kW and keep utilisation and the verdicts.
    args => ({
      args: { ...args, design_it_load_kw: args.design_it_load_kw * 2, path_ratings_kw: args.path_ratings_kw.map(x => x * 2) },
      check: (a, b) => close(b.usable_kw, 2 * a.usable_kw, 1e-12)
        && close(b.utilisation, a.utilisation, 1e-12)
        && b.concurrently_maintainable === a.concurrently_maintainable
        && b.fault_tolerant === a.fault_tolerant,
    }),
  ],
};
