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
    checked: i => `Workbook estimate of calm spells below Hs ${q(i, 'h_t_m')} for a Weibull of shape ${i.k} and scale ${q(i, 'lam_m')}`,
    still: 'the Weibull fit against the site Hs record, the assumed attribution of the workbook formulas to Kuwashima and Hogben, and the operation duration with its contingency',
    limit: { none: 'No limit is an input: the tool returns persistence statistics, not a check against an operation duration.' },
    sweep: { input: 'h_t_m', span: [0.8, 1.2], y: 'tau_calm_mean_days' },
  }),
  answer: (i, r, n) => `Hs is below the limit ${n(r.P_below * 100)} % of the time; the mean calm spell lasts ${n(r.tau_calm_mean_days)} days `
    + `and the mean storm ${n(r.tau_storm_mean_days)} days.`,
};
