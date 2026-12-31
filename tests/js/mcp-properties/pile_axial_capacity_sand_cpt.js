'use strict';

// Property spec for pile_axial_capacity_sand_cpt; the format is in _helpers.js.
const { uniform, pick, notBelow, close } = require('./_helpers');

module.exports = {
  // Invented sand profiles on a 0.5 m grid, qc rising with depth, open- or closed-ended piles.
  cases: r => {
    const d = uniform(r, 0.3, 2.5);
    const length = uniform(r, 5, 60);
    const depth = Array.from({ length: Math.ceil((length + 1.5 * d) / 0.5) + 2 }, (_, i) => i * 0.5);
    const q0 = uniform(r, 1000, 10000);
    const rate = uniform(r, 0, 800);
    const gamma = uniform(r, 7, 11);
    return {
      depth_m: depth, qc_kpa: depth.map(z => q0 + rate * z), sigma_v_kpa: depth.map(z => gamma * z),
      outer_diameter_m: d, inner_diameter_m: pick(r, [0, 0.9 * d, 0.95 * d]), penetration_m: length,
      load_direction: pick(r, ['compression', 'tension']),
    };
  },
  paths: [
    // A stronger sand (qc doubled) cannot lower the shaft or base capacity.
    args => ({
      args: { ...args, qc_kpa: args.qc_kpa.map(q => 2 * q) },
      check: (a, b) => notBelow(b.shaft_kn, a.shaft_kn) && notBelow(b.base_kn, a.base_kn),
    }),
    // The total is the shaft plus the base.
    args => ({ args, check: (a, b) => close(b.total_kn, b.shaft_kn + b.base_kn, 1e-12) }),
  ],
};
