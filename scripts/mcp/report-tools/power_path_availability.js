'use strict';

// Report entries for power_path_availability (format in README.md).
module.exports = {
  labels: {
    unit_ratings_kw: ['Rating of each paralleled unit', 'P_r', 'kW'],
    forced_outage_rates: ['Forced outage rate of each unit', 'q', '—'],
    load_kw: ['Load to carry', 'P', 'kW'],
    n_plus_k: ['Redundancy checked', 'k', '—'],
    installed_kw: ['Installed capacity', 'P_inst', 'kW'],
    units_installed: ['Units installed', 'n', '—'],
    units_required_n: ['Units needed to carry the load', 'N', '—'],
    capacity_outage_table: ['Capacity-outage probability table', 'COPT', '—'],
    capacity_out_kw: ['Capacity out', 'C_out', 'kW'],
    probability: ['Probability of exactly that outage', 'p', '—'],
    cumulative_probability: ['Probability of that outage or more', 'P_cum', '—'],
    loss_of_load_probability: ['Loss-of-load probability', 'LOLP', '—'],
    availability: ['Availability (1 - LOLP)', 'A', '—'],
    loss_of_load_h_per_yr: ['Loss-of-load hours per year', 'LOLE', 'h/yr'],
    meets_n_plus_k: ['Installed count meets N+k', 'N+k', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Loss-of-load probability of the paralleled units for ${q(i, 'load_kw')} of load`,
    still: 'common-cause failure, repair crews, switching and transfer, and the source of the outage rates',
    limit: { none: 'No availability target is judged: the tool reports the probability, not a pass or fail.' },
    sweep: { input: 'load_kw', span: [0.5, 1.5], y: 'loss_of_load_probability' },
  }),
  answer: (i, r, n) => `The loss-of-load probability is ${n(r.loss_of_load_probability)}, an availability of `
    + `${n(r.availability)} and ${n(r.loss_of_load_h_per_yr)} h/yr; ${n(r.units_required_n)} of `
    + `${n(r.units_installed)} units carry the load.`,
};
