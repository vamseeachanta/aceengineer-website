'use strict';

// Report entries for metocean_weibull_hs (format in README.md).
module.exports = {
  labels: {
    hs_m: ['Significant wave height', 'H_s', 'm'],
    n_params: ['Weibull parameters fitted', 'n', '—'],
    exceedance_probabilities: ['Probabilities of exceedance per sample', 'p', '—'],
    n_samples: ['Number of samples', 'n', '—'],
    weibull_shape: ['Weibull shape', 'k', '—'],
    scale_m: ['Weibull scale', 'λ', 'm'],
    location_m: ['Weibull location', 'c', 'm'],
    log_likelihood: ['Log-likelihood of the fit', 'ln L', '—'],
    hs_at_exceedance: ['Hs at each probability of exceedance', 'Hs(p)', 'm'],
  },
  plot: () => ({
    checked: i => `Weibull fit (${i.n_params} parameters) of ${i.hs_m.length} Hs samples`,
    still: 'a return-period analysis on independent storm peaks or yearly maxima, and the fit at the site and season of the design',
    limit: { none: 'No limit is an input: the tool gives the fit and Hs at each probability, it gives no verdict.' },
    sweep: { none: 'No single input is swept: the fit depends on the whole sample, not on one number.' },
  }),
  primary: 'scale_m',
  answer: (i, r, n) => `The ${i.n_params}-parameter Weibull fit of ${r.n_samples} Hs samples has shape ${n(r.weibull_shape)} and `
    + `scale ${n(r.scale_m)} m${r.location_m ? ` with location ${n(r.location_m)} m` : ''}`
    + (r.hs_at_exceedance.length ? `; ${r.hs_at_exceedance.map(h => `Hs ${n(h.hs_m)} m at p = ${h.probability}`).join(', ')}.` : '.'),
};
