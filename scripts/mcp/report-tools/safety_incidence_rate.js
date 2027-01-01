'use strict';

// Report entries for safety_incidence_rate (format in README.md).
module.exports = {
  labels: {
    incident_count: ['Cases counted', 'N', '—'],
    hours_worked: ['Employee-hours worked', 'EH', 'h'],
    peer_rates: ['Peer rates', 'rates', 'cases/200,000 h'],
    rate_per_200000_hours: ['Incidence rate', 'IR', 'cases/200,000 h'],
    formula: ['Formula with the inputs', 'IR = N x 200,000 / EH', '—'],
    peer_quartiles: ['Peer quartiles', 'Q', 'cases/200,000 h'],
    q1: ['First quartile of the peer rates', 'Q1', 'cases/200,000 h'],
    median: ['Median of the peer rates', 'Q2', 'cases/200,000 h'],
    q3: ['Third quartile of the peer rates', 'Q3', 'cases/200,000 h'],
    peer_position: ['Rate among the peer quartiles', 'position', '—'],
    base_hours: ['Base hours', '200,000', 'h'],
  },
  plot: () => ({
    checked: i => `Incidence rate of ${i.incident_count} cases in ${i.hours_worked} h`,
    still: 'the classification of the cases and the hours, which the user supplies',
    limit: { none: 'No limit is an input: the tool gives no acceptance threshold or verdict.' },
    sweep: { none: 'The rate is linear in the cases and inverse in the hours; a sweep adds nothing.' },
  }),
  primary: 'rate_per_200000_hours',
  answer: (i, r, n) => `${i.incident_count} cases in ${n(i.hours_worked)} h give ${n(r.rate_per_200000_hours)} cases per 200,000 h.`,
};
