'use strict';

// Report entries for critical_power_capacity_screen (format in README.md).
module.exports = {
  labels: {
    design_it_load_kw: ['Critical IT load to carry', 'P', 'kW'],
    topology: ['Redundancy topology', 'topology', '—'],
    path_ratings_kw: ['Rating of each path, module or block', 'P_r', 'kW'],
    derating_factors: ['Derating factors', 'f', '—'],
    maintenance_mode: ['One unit out for planned work', 'maint', '—'],
    derating_product: ['Product of derating factors', 'f_d', '—'],
    usable_kw_per_path: ['Usable rating of each path', 'P_u', 'kW'],
    usable_kw: ['Usable capacity of the topology', 'P_usable', 'kW'],
    path_load_kw: ['Load on each path', 'P_load', 'kW'],
    normal_shortfall_kw: ['Load not carried with every unit running', 'ΔP_0', 'kW'],
    maintenance_unit: ['Unit out for maintenance', 'out', '—'],
    worst_single_failure: ['Worst single failure', 'N-1', '—'],
    remaining_kw: ['Capacity left after the failure', 'P_rem', 'kW'],
    shortfall_kw: ['Load not carried after the failure', 'ΔP', 'kW'],
    fault_tolerant: ['Fault tolerant (capacity view)', 'FT', '—'],
    declared_redundancy_shortfall_kw: ['Load not carried after the losses the topology declares', 'ΔP_decl', 'kW'],
    declared_redundancy_met: ['Declared redundancy holds (capacity view)', 'decl', '—'],
    single_points_of_failure: ['Single points of failure', 'SPOF', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Critical power capacity and the worst single failure for ${q(i, 'design_it_load_kw')} of IT load`,
    still: 'switchgear, transfer switches, cables, controls, transfer time and ride-through, and the failure-rate data',
    limit: { none: 'No tier is judged: the tool checks capacity after one loss, not a certification.' },
    sweep: { input: 'design_it_load_kw', span: [0.5, 1.5], y: 'utilisation' },
  }),
  answer: (i, r, n) => `Usable capacity is ${n(r.usable_kw)} kW at a highest utilisation of ${n(r.utilisation)}; `
    + `the worst single failure leaves ${n(r.worst_single_failure.shortfall_kw)} kW not carried, and the topology is `
    + `${r.concurrently_maintainable ? '' : 'not '}concurrently maintainable (capacity view).`,
};
