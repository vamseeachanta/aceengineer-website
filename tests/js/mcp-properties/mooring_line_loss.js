'use strict';

// Property spec for mooring_line_loss; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  // Invented symmetric four-line chain spreads; pretension above the hanging weight.
  cases: r => {
    const depth = uniform(r, 100, 400);
    const length = depth * uniform(r, 4, 6);
    const w = uniform(r, 0.8, 2);
    const pre = w * depth * uniform(r, 2.5, 4);
    return {
      water_depth_m: depth,
      lines: [[30, 0], [0, 30], [-30, 0], [0, -30]].map(([x, y]) => ({ xyz_m: [x, y, -10], pre_kn: pre, segs: [[length, w, logUniform(r, 3e5, 2e6), pre * 8]] })),
      load_kn: pre * uniform(r, 0, 0.4), load_deg: 0,
    };
  },
  // The largest offset with a line lost need not grow with the load: a case offset against the load shrinks.
  dirs: { load_kn: ['+intact.offset_m'] },
};
