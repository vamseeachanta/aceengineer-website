'use strict';

// Property spec for spudcan_punch_through_risk_zone; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented strong-over-weak capacities around the Jack-up conference 2025, Paper 13 Table 2 span (preload 30 to 113 MN).
  cases: r => {
    const preload = uniform(r, 30000, 110000);
    const qMax = preload * uniform(r, 0.5, 2.3);
    return { q_max_kn: qMax, q_min_kn: qMax * uniform(r, 0.3, 1), preload_kn: preload };
  },
  // A larger peak raises Fs; a larger preload lowers Fs and Rp.
  dirs: {
    q_max_kn: ['+fs'],
    preload_kn: ['-fs', '-rp'],
  },
  // Fs and Rp are ratios of forces: one force unit for all three gives the same answer.
  scale: [
    { by: { q_max_kn: 1000, q_min_kn: 1000, preload_kn: 1000 }, expect: { fs: 1, rp: 1 } },
  ],
};
