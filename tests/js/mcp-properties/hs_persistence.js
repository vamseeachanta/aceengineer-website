'use strict';

// Property spec for hs_persistence; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented Hs Weibulls (shape 1 to 3, scale 0.5 to 4 m) with a working limit between 0.5 and 1.5 times the scale.
  cases: r => {
    const lam = uniform(r, 0.5, 4);
    return { k: uniform(r, 1, 3), lam_m: lam, h_t_m: lam * uniform(r, 0.5, 1.5) };
  },
  // A higher working limit means Hs is below it more often, calm spells last longer and storms are shorter.
  dirs: {
    h_t_m: ['+P_below', '+tau_calm_mean_days', '-tau_storm_mean_days'],
    lam_m: ['-P_below', '-tau_calm_mean_days'],
  },
  // Scaling the Weibull scale and the working limit together leaves every output unchanged.
  scale: [
    { by: { lam_m: 2, h_t_m: 2 }, expect: { P_below: 1, tau_calm_mean_days: 1, tau_storm_mean_days: 1 } },
  ],
};
