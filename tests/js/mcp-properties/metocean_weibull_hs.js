'use strict';

// Property spec for metocean_weibull_hs; the format is in _helpers.js.
const { uniform, pick, close } = require('./_helpers');

// Weibull samples by inversion of a seeded uniform stream: shape 1.1 to 2.5, scale 0.5 to 4 m.
const sample = (r, n, k, s) => Array.from({ length: n }, () => s * (-Math.log(1 - r())) ** (1 / k));

module.exports = {
  cases: r => ({
    hs_m: sample(r, Math.floor(uniform(r, 30, 300)), uniform(r, 1.1, 2.5), uniform(r, 0.5, 4)),
    n_params: 2,
    exceedance_probabilities: [pick(r, [0.5, 0.2]), 0.1, 0.01],
  }),
  dirs: {},
  paths: [
    // Multiplying every sample by 2 doubles the scale and every Hs and leaves the shape unchanged.
    args => ({
      args: { ...args, hs_m: args.hs_m.map(h => 2 * h) },
      check: (a, b) => close(b.weibull_shape, a.weibull_shape, 1e-9) && close(b.scale_m, 2 * a.scale_m, 1e-9)
        && b.hs_at_exceedance.every((h, i) => close(h.hs_m, 2 * a.hs_at_exceedance[i].hs_m, 1e-9)),
    }),
    // A lower probability of exceedance never gives a lower Hs.
    args => ({
      args,
      check: (a, b) => b.hs_at_exceedance.every((h, i, all) => i === 0 || h.hs_m >= all[i - 1].hs_m),
    }),
    // The order of the samples does not change the fit.
    args => ({
      args: { ...args, hs_m: [...args.hs_m].reverse() },
      check: (a, b) => close(b.weibull_shape, a.weibull_shape, 1e-9) && close(b.scale_m, a.scale_m, 1e-9),
    }),
  ],
};
