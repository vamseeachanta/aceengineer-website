'use strict';

// Report entries for generation_capacity_reliability (format in README.md).
module.exports = {
  labels: {
    unit_ratings_mw: ['Unit ratings', 'C', 'MW'],
    forced_outage_rates: ['Unit forced outage rates', 'q', '—'],
    load_mw: ['Constant load', 'L', 'MW'],
    n_plus_k: ['Largest units out in the N+k check', 'k', '—'],
    installed_capacity_mw: ['Installed capacity', 'C_inst', 'MW'],
    capacity_outage_table: ['Capacity outage probability table', 'COPT', '—'],
    capacity_out_mw: ['Capacity on outage', 'X', 'MW'],
    capacity_available_mw: ['Capacity available', 'C_av', 'MW'],
    probability: ['Probability of exactly this outage', 'p', '—'],
    cumulative_probability: ['Probability of this outage or more', 'P', '—'],
    loss_of_load_probability: ['Loss-of-load probability', 'LOLP', '—'],
    probability_load_served: ['Probability the load is served', '1 - LOLP', '—'],
    loss_of_load_expectation_h_per_yr_constant_load: ['Loss-of-load expectation at constant load', 'LOLE', 'h/yr'],
    expected_available_capacity_mw: ['Expected available capacity', 'E[C_av]', 'MW'],
    expected_capacity_availability: ['Expected capacity availability', 'A_C', '—'],
    capacity_after_outage_mw: ['Capacity after the k largest units are out', 'C_k', 'MW'],
    margin_mw: ['Margin above the load', 'C_k - L', 'MW'],
    passes: ['N+k check passes', 'N+k', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Generation capacity reliability for a load of ${q(i, 'load_mw')}`,
    still: 'the forced outage rate source, common-cause outages, fuel supply, derated states and scheduled overhauls',
    limit: { none: 'No LOLP or LOLE target is an input: the tool reports the probability, it does not judge it against a criterion.' },
    sweep: { input: 'load_mw', span: [0.5, 1.5], y: 'loss_of_load_expectation_h_per_yr_constant_load' },
  }),
  answer: (i, r, n) => `Loss-of-load probability at ${n(r.load_mw)} MW is ${n(r.loss_of_load_probability)}, `
    + `${n(r.loss_of_load_expectation_h_per_yr_constant_load)} h per year at constant load; the N+${r.n_plus_k.k} check `
    + `${r.n_plus_k.passes ? 'passes' : 'fails'} with a margin of ${n(r.n_plus_k.margin_mw)} MW.`,
};
