'use strict';

// Report entries for pile_axial_capacity_sand_icp05 (format in README.md).
module.exports = {
  labels: {
    qc_kpa: ['Cone resistance', 'q_c', 'kPa'],
    sigma_v_kpa: ['Vertical effective stress', "σ'_v", 'kPa'],
    delta_f_deg: ['Constant-volume pile-sand interface friction angle', 'δ_f', 'deg'],
    base_kn: ['Base capacity at 0.1 D', 'Q_b', 'kN'],
    load_direction: ['Load direction', 'dir', '—'],
    total_kn: ['Total axial capacity', 'Q_t', 'kN'],
    plugged: ['Plugged (ICP-05 plug test)', 'plug', '—'],
    equivalent_radius_m: ['Equivalent radius', 'R*', 'm'],
    qc_avg_kpa: ['Mean qc within 1.5 D of the tip', 'q_c,avg', 'kPa'],
  },
  plot: ({ q }) => ({
    checked: i => `ICP-05 axial capacity of a ${q(i, 'outer_diameter_m')} pile driven ${q(i, 'penetration_m')} into sand`,
    still: 'the sand classification (siliceous), the constant-volume interface friction angle, relative density for the plug test, set-up time, layered-sand filtering of qc,avg, cyclic loading and the design factors',
    limit: { none: 'No design load is an input: the tool gives the static capacity, it does not apply a safety factor.' },
    sweep: { input: 'penetration_m', span: [0.6, 1.0], y: 'total_kn' },
  }),
  primary: 'total_kn',
};
