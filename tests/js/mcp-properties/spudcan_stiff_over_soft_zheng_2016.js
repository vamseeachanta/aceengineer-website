'use strict';

// Property spec for spudcan_stiff_over_soft_zheng_2016; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented stiff-over-soft profiles inside the Lee et al. (2022) calibration range (s_ub/s_ut 0.25-0.8, t/D 0.25-2.5).
  cases: r => {
    const diameter = uniform(r, 8, 20);
    const crust = diameter * uniform(r, 0.25, 2.5);
    const soft = uniform(r, 8, 30);
    return {
      diameter_m: diameter,
      crust_thickness_m: Math.min(crust, 30),
      su_crust_kpa: soft / uniform(r, 0.25, 0.8),
      su_soft_kpa: soft,
    };
  },
  // A thicker stiff layer or a stronger one raises the fitted peak; a thicker layer also deepens the peak.
  dirs: {
    crust_thickness_m: ['+q_peak_kpa', '+d_peak_m'],
    su_crust_kpa: ['+q_peak_kpa'],
  },
  // The fit is homogeneous of degree one in the two strengths at fixed geometry (k = 0).
  scale: [
    { by: { su_crust_kpa: 2, su_soft_kpa: 2 }, expect: { q_peak_kpa: 2, q_peak_over_su_soft: 1, d_peak_m: 1 } },
  ],
};
