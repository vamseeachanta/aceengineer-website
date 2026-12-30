'use strict';

// Report entries for rainflow_cycle_count (format in README.md).
module.exports = {
  labels: {
    stress_history_mpa: ['Stress history', 'σ(t)', 'MPa'],
    bin_width_mpa: ['Histogram bin width', 'w', 'MPa'],
    residual_turning_points_mpa: ['Residual turning points', 'σ_res', 'MPa'],
    bin_edges_mpa: ['Histogram bin edges', 'edges', 'MPa'],
    full_cycles: ['Full cycles', 'n_full', '—'],
    half_cycles: ['Half cycles', 'n_half', '—'],
    total_cycles: ['Cycles counted', 'n', '—'],
    max_stress_range_mpa: ['Largest stress range', 'Δσ_max', 'MPa'],
  },
  plot: () => ({
    checked: i => `Rainflow count of a history of ${i.stress_history_mpa.length} stress values`,
    still: 'the fatigue damage of the counted cycles (sn_fatigue_life) and any mean-stress correction',
    limit: { none: 'No limit is an input: the tool counts cycles, it gives no verdict.' },
    sweep: { none: 'A sweep of one input does not apply to a whole stress history.' },
  }),
  primary: 'total_cycles',
  answer: (i, r, n) => `Rainflow counting gives ${n(r.total_cycles)} cycles (${r.full_cycles} full, ${r.half_cycles} half); `
    + `the largest range is ${n(r.max_stress_range_mpa)} MPa.`,
};
