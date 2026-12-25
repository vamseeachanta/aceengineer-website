'use strict';

// Property spec for mooring_line_utilisation; the format is in _helpers.js.
const { uniform } = require('./_helpers');

// Invented symmetric four-line spreads: anchors placed between the slack and lift-off reach of each line.
module.exports = {
  cases: r => {
    const depth = uniform(r, 80, 1500);
    const length = depth * uniform(r, 3, 6);
    const z = depth - 10;
    const radius = 40 + length - z * uniform(r, 0.35, 0.6);
    const mbs = uniform(r, 3000, 20000);
    const weight = uniform(r, 50, 400);
    const lines = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([cx, cy]) => ({
      fairlead_m: [40 * cx, 40 * cy, -10], anchor_m: [radius * cx, radius * cy],
      length_m: length, submerged_kg_per_m: weight, mbs_kn: mbs,
    }));
    return { water_depth_m: depth, lines, offset_m: uniform(r, 0, 5), condition: 'intact', dynamic_factor: uniform(r, 1.05, 2) };
  },
  // A larger dynamic factor never lowers the governing utilisation; more surge toward +x never lowers it either.
  dirs: {
    dynamic_factor: ['+governing_utilisation'],
    offset_m: ['+governing_utilisation'],
  },
};
