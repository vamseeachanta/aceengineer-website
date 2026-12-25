'use strict';

// Property spec for pipe_embedment; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented pipelines on soft clay with touchdown inputs; weights beyond the method limit are refused and skipped.
  cases: r => ({
    diameter_m: uniform(r, 0.2, 1.2),
    submerged_weight_kn_per_m: uniform(r, 0.5, 4),
    gamma_submerged_kn_per_m3: uniform(r, 4, 9),
    drainage: 'undrained',
    su_mudline_kpa: uniform(r, 1, 10),
    su_gradient_kpa_per_m: uniform(r, 0, 3),
    bending_stiffness_knm2: uniform(r, 1e4, 5e5),
    lay_tension_kn: uniform(r, 600, 3000),
  }),
  // A heavier pipe sinks deeper; stronger clay holds it higher; more lay tension lowers the touchdown concentration.
  dirs: {
    submerged_weight_kn_per_m: ['+static_embedment_m', '+as_laid_embedment_m'],
    su_mudline_kpa: ['-static_embedment_m', '-as_laid_embedment_m'],
    su_gradient_kpa_per_m: ['-static_embedment_m'],
    lay_tension_kn: ['-lay_factor', '-as_laid_embedment_m'],
  },
};
