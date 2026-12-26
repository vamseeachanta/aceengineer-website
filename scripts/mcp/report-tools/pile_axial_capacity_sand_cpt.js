'use strict';

// Report entries for pile_axial_capacity_sand_cpt (format in README.md).
module.exports = {
  labels: {
    qc_kpa: ['Cone resistance', 'q_c', 'kPa'],
    sigma_v_kpa: ['Vertical effective stress', "σ'_v", 'kPa'],
    base_kn: ['Base capacity at 0.1 D', 'Q_b', 'kN'],
    penetration_m: ['Pile penetration below the mudline', 'L', 'm'],
    load_direction: ['Load direction', 'dir', '—'],
    total_kn: ['Total axial capacity', 'Q_t', 'kN'],
    plug_length_ratio: ['Plug length ratio', 'PLR', '—'],
    effective_area_ratio: ['Effective area ratio', 'A_re', '—'],
    qp_kpa: ['Mean qc within 1.5 D of the tip', 'q_p', 'kPa'],
  },
  plot: ({ q }) => ({
    checked: i => `Unified CPT axial capacity of a ${q(i, 'outer_diameter_m')} pile driven ${q(i, 'penetration_m')} into sand`,
    still: 'the sand classification (clean siliceous), set-up time, layered-sand filtering of qp, cyclic loading and the design factors',
    limit: { none: 'No design load is an input: the tool gives the static capacity, it does not apply a safety factor.' },
    sweep: { input: 'penetration_m', span: [0.6, 1.0], y: 'total_kn' },
  }),
  primary: 'total_kn',
};
