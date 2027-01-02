'use strict';

// Property spec for resource_volumetrics; the format is in _helpers.js.
const { uniform, notBelow, close } = require('./_helpers');

const triangle = (r, lo, hi) => {
  const a = uniform(r, lo, hi);
  const b = uniform(r, lo, hi);
  const [low, high] = a < b ? [a, b] : [b, a];
  return [low, uniform(r, low, high), high];
};

module.exports = {
  // Invented prospects: 100 to 20,000 acres, 10 to 300 ft of pay, ranges or single values, 500 draws.
  cases: r => ({
    area_acres: triangle(r, 100, 20000),
    net_pay_ft: triangle(r, 10, 300),
    porosity: triangle(r, 0.05, 0.35),
    water_saturation: [uniform(r, 0.1, 0.5)],
    oil_fvf_rb_per_stb: [uniform(r, 1.05, 1.8)],
    recovery_factor: triangle(r, 0.05, 0.6),
    draws: 500,
    seed: Math.floor(uniform(r, 0, 1000)),
  }),
  paths: [
    // Doubling every area value doubles every draw of oil in place (same random stream), so each percentile doubles.
    args => ({
      args: { ...args, area_acres: args.area_acres.map(v => v * 2) },
      check: (a, b) => ['p90_stb', 'p50_stb', 'p10_stb', 'mean_stb'].every(k => close(b.oil_in_place_stb[k], 2 * a.oil_in_place_stb[k], 1e-12)),
    }),
    // Exceedance order: P90 <= P50 <= P10, and recoverable oil never exceeds oil in place.
    args => ({
      args,
      check: (a, b) => ['oil_in_place_stb', 'recoverable_stb'].every(k => notBelow(b[k].p50_stb, b[k].p90_stb) && notBelow(b[k].p10_stb, b[k].p50_stb))
        && ['p90_stb', 'p50_stb', 'p10_stb', 'mean_stb'].every(k => notBelow(b.oil_in_place_stb[k], b.recoverable_stb[k])),
    }),
  ],
};
