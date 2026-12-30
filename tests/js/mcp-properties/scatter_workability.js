'use strict';

// Property spec for scatter_workability; the format is in _helpers.js.
const { uniform, notBelow, close } = require('./_helpers');

module.exports = {
  cases: r => {
    const hs = [0.5, 1.5, 2.5, 3.5];
    const tp = [5, 8, 11];
    return { Hs: hs, Tp: tp, counts: hs.map(() => tp.map(() => Math.floor(r() * 100))), limits: tp.map(() => uniform(r, 0.5, 4)) };
  },
  paths: [
    args => ({ args: { ...args, limits: args.limits.map(l => l * 1.2) }, check: (a, b) => notBelow(b.operability_pct, a.operability_pct) }),
    args => ({ args: { ...args, counts: args.counts.map(row => row.map(c => c * 3)) }, check: (a, b) => close(a.operability_pct, b.operability_pct) }),
  ],
};
