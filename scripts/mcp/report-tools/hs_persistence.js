'use strict';

// Report entries for hs_persistence (format in README.md).
module.exports = {
  labels: {
    k: ['Weibull shape of Hs', 'k', ''],
    lam_m: ['Weibull scale of Hs', 'lam', 'm'],
    h_t_m: ['Hs working limit', 'h_t', 'm'],
    P_below: ['Probability Hs is below the limit', 'P', ''],
    tau_calm_mean_days: ['Mean calm-spell duration', 'tau_l', 'days'],
    tau_storm_mean_days: ['Mean storm duration', 'tau_g', 'days'],
    x: ['Calm duration over its mean', 'x', ''],
    calm_duration_cdf: ['Probability a calm spell is shorter than x tau_l', 'P(tau < x tau_l)', ''],
  },
  plot: ({ q }) => ({
    checked: i => `Calm persistence (assumed workbook variant) below Hs ${q(i, 'h_t_m')} for a Weibull of shape ${i.k} and scale ${q(i, 'lam_m')}`,
    still: 'the Weibull fit against the site Hs record, the choice of workbook C or EquiMar k for A and beta, and the operation duration with its contingency',
    limit: { none: 'No limit is an input: the tool returns persistence statistics, not a check against an operation duration.' },
    sweep: { input: 'h_t_m', span: [0.8, 1.2], y: 'tau_calm_mean_days' },
  }),
  answer: (i, r, n) => `Hs is below the limit ${n(r.P_below * 100)} % of the time. The assumed workbook variant gives a mean calm spell of ${n(r.tau_calm_mean_days)} days `
    + `and a mean storm of ${n(r.tau_storm_mean_days)} days.`,
};
