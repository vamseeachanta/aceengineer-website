'use strict';

// Report entries for cooling_redundancy_screen (format in README.md).
module.exports = {
  labels: {
    it_load_kw: ['Cooling load to carry', 'Q', 'kW'],
    subsystems: ['Subsystems in series', 'subsystems', '—'],
    unit_capacity_kw: ['Cooling capacity of one unit', 'Q_u', 'kW'],
    configuration: ['Redundancy configuration', 'config', '—'],
    n_units: ['Units installed (k-of-n)', 'n', '—'],
    k_units: ['Units that carry the load (k-of-n)', 'k', '—'],
    mtbf_h: ['Unit mean time between failures', 'MTBF', 'h'],
    mttr_h: ['Unit mean time to restore', 'MTTR', 'h'],
    header: ['Distribution header', 'header', '—'],
    header_basis: ['Header reliability basis', 'basis', '—'],
    header_mtbf_h: ['Header mean time between failures', 'MTBF_h', 'h'],
    header_mttr_h: ['Header mean time to restore', 'MTTR_h', 'h'],
    header_availability: ['Header availability', 'A_h', '—'],
    availability: ['Steady-state availability', 'A_s', '—'],
    downtime_h_per_yr: ['Expected downtime', 't_down', 'h/yr'],
    single_points_of_failure: ['Single points of failure', 'SPOF', '—'],
    concurrently_maintainable: ['Concurrently maintainable', 'CM', '—'],
    units_installed: ['Units installed', 'n', '—'],
    units_required: ['Units needed for the load', 'k', '—'],
    trains: ['Independent trains', 'trains', '—'],
    installed_capacity_kw: ['Installed cooling capacity', 'Q_inst', 'kW'],
    spare_capacity_kw: ['Spare capacity above the load (per train for 2N)', 'Q_spare', 'kW'],
    unit_availability: ['Unit availability', 'A', '—'],
    failures_per_yr: ['Subsystem failure frequency', 'w', '1/yr'],
    comparison: ['Comparison over N, N+1, N+2 and 2N', 'comparison', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Cooling redundancy and availability for ${q(i, 'it_load_kw')} of cooling load`,
    still: 'the failure-rate source for MTBF and MTTR, common-cause failures, controls and power supply, and the header valves',
    limit: { none: 'No availability target is an input: the tool compares configurations, it does not judge one against a tier.' },
    sweep: { input: 'it_load_kw', span: [0.5, 1.5], y: 'downtime_h_per_yr' },
  }),
  answer: (i, r, n) => {
    const scope = r.header_availability === null ? 'Excluding the header, steady-state' : 'Plant steady-state';
    const availability = r.availability === null
      ? `${scope} availability is not established because subsystem reliability data are missing.`
      : `${scope} availability is ${n(r.availability)}, about ${n(r.downtime_h_per_yr)} h of cooling loss per year.`;
    return `${availability} The plant is ${r.concurrently_maintainable ? '' : 'not '}concurrently maintainable.`;
  },
};
