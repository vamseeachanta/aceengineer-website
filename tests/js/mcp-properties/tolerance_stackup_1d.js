'use strict';

// Property spec for tolerance_stackup_1d; the format is in _helpers.js.
const { uniform, pick, notBelow, close } = require('./_helpers');

module.exports = {
  // Invented chains of two to six links with mixed directions and distributions.
  cases: r => {
    const n = 2 + Math.floor(r() * 5);
    const chain = [];
    for (let i = 0; i < n; i += 1) {
      chain.push({ nominal: uniform(r, 1, 200), tol: uniform(r, 0.001, 0.5), direction: i === 0 ? 1 : pick(r, [1, -1]),
        distribution: pick(r, ['normal', 'uniform', 'triangular']) });
    }
    return { dimension_chain: chain, method: pick(r, ['worst_case', 'rss']) };
  },
  paths: [
    // A wider band on the first link cannot narrow the worst-case or RSS range.
    args => {
      const chain = args.dimension_chain.map(l => ({ ...l }));
      chain[0].tol *= 1.5;
      return {
        args: { ...args, dimension_chain: chain },
        check: (a, b) => notBelow(b.worst_case.max - b.worst_case.min, a.worst_case.max - a.worst_case.min)
          && notBelow(b.rss.half_band, a.rss.half_band),
      };
    },
    // The RSS band never exceeds the worst-case band, and the variance shares total 100 %.
    args => ({
      args,
      check: (a, b) => notBelow((b.worst_case.max - b.worst_case.min) / 2, b.rss.half_band)
        && close(b.variance_contribution.reduce((s, v) => s + v.percent, 0), 100, 1e-9),
    }),
  ],
};
