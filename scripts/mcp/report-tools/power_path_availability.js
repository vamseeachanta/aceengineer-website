'use strict';

// Report entries for power_path_availability (format in README.md).
module.exports = {
  labels: {
    unit_ratings_kw: ['Rating of each paralleled unit', 'P_r', 'kW'],
    forced_outage_rates: ['Unit forced outage rates', 'q', '—'],
    load_kw: ['Load to carry', 'P', 'kW'],
    n_plus_k: ['Largest units out in the N+k check', 'k', '—'],
    installed_kw: ['Installed capacity', 'P_inst', 'kW'],
    units_installed: ['Units installed', 'n', '—'],
    units_required_n: ['Units needed to carry the load', 'N', '—'],
    capacity_outage_table: ['Capacity outage probability table', 'COPT', '—'],
    capacity_out_kw: ['Capacity out', 'C_out', 'kW'],
    probability: ['Probability of exactly this outage', 'p', '—'],
    cumulative_probability: ['Probability of this outage or more', 'P', '—'],
    loss_of_load_probability: ['Loss-of-load probability', 'LOLP', '—'],
    availability: ['Steady-state availability', 'A_s', '—'],
    loss_of_load_h_per_yr: ['Loss-of-load hours per year', 'LOLE', 'h/yr'],
    meets_n_plus_k: ['Installed count meets N+k', 'N+k', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Loss-of-load probability of the paralleled units for ${q(i, 'load_kw')} of load`,
    still: 'common-cause failure, repair crews, switching and transfer, and the source of the outage rates',
    limit: { none: 'No availability target is judged: the tool reports the probability, not a pass or fail.' },
    sweep: { input: 'load_kw', span: [0.5, 1.5], y: 'loss_of_load_h_per_yr' },
  }),
  answer: (i, r, n) => `The loss-of-load probability is ${n(r.loss_of_load_probability)}, an availability of `
    + `${n(r.availability)} and ${n(r.loss_of_load_h_per_yr)} h/yr; `
    + (r.units_required_n === null
      ? `all ${n(r.units_installed)} units together do not carry the load.`
      : `${n(r.units_required_n)} of ${n(r.units_installed)} units carry the load.`),
};
