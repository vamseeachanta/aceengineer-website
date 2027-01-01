'use strict';

// Property spec for subsea_layout_length; the format is in _helpers.js.
const { uniform, close, notAbove } = require('./_helpers');

module.exports = {
  // Invented fields: eight wells in a 20 km square and a fixed host outside it.
  cases: r => ({
    wells: Array.from({ length: 8 }, (_, i) => ({ id: `W${i + 1}`, x_km: uniform(r, 0, 20), y_km: uniform(r, 0, 20) })),
    n_manifolds: 2,
    host: { x_km: uniform(r, 25, 40), y_km: uniform(r, 0, 20) },
  }),
  dirs: {},
  paths: [
    // The total never exceeds the straight lines from every well to the host.
    args => ({
      args,
      check: a => notAbove(a.total_length_km, args.wells.reduce((s, w) => s
        + Math.hypot(w.x_km - args.host.x_km, w.y_km - args.host.y_km), 0) + 1e-6),
    }),
    // Doubling every coordinate doubles the total, up to the engine's 1e-6 km rounding.
    args => ({
      args: { ...args, wells: args.wells.map(w => ({ ...w, x_km: 2 * w.x_km, y_km: 2 * w.y_km })),
        host: { x_km: 2 * args.host.x_km, y_km: 2 * args.host.y_km } },
      check: (a, b) => close(b.total_length_km, 2 * a.total_length_km, 1e-6),
    }),
  ],
};
