'use strict';

// Property spec for extreme_wave_height; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Yearly maxima drawn from a Gumbel distribution with random location and scale.
  cases: r => {
    const [mu, beta] = [uniform(r, 2, 10), uniform(r, 0.3, 2)];
    const n = 10 + Math.floor(r() * 60);
    const maxima = Array.from({ length: n }, () => +(mu - beta * Math.log(-Math.log(uniform(r, 0.02, 0.98)))).toFixed(2));
    return { annual_maxima_m: maxima, return_periods_years: [pick(r, [2, 5, 10]), pick(r, [25, 50, 100]), pick(r, [200, 1000])] };
  },
  paths: [
    // Adding 1 m to every maximum adds 1 m to every level, within the fit tolerance: SciPy's Nelder-Mead
    // (and this port of it) stops at xtol 1e-4, which moves a 1000-year level by about 1e-3 m.
    args => ({
      args: { ...args, annual_maxima_m: args.annual_maxima_m.map(x => x + 1) },
      // Below xi = -0.5 the fit is not regular and the tool warns that the levels are unreliable.
      check: (a, b) => a.gev_shape_xi < -0.5
        || b.return_levels.every((l, i) => Math.abs(l.hs_m - a.return_levels[i].hs_m - 1) <= 5e-4 * l.hs_m),
    }),
    // A longer return period never gives a lower level.
    args => ({ args, check: (a, b) => b.return_levels.every((l, i) => i === 0 || l.hs_m >= b.return_levels[i - 1].hs_m) }),
  ],
};
