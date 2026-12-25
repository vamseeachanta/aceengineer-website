'use strict';

// Property spec for stress_joint_profile; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented risers: 0.2 to 0.5 m pipe, stress joint 1.5 to 2 times the wall over 2 to 5 m.
  cases: r => {
    const od = uniform(r, 0.2, 0.5);
    const wt = od * uniform(r, 0.06, 0.1);
    const l = uniform(r, 2, 5);
    return {
      od_m: od, wt_m: wt, wt_top_m: wt * uniform(r, 1.5, 2), l1_m: l * uniform(r, 0.05, 0.2), l_m: l, taper_k_per_m: 0,
      e_gpa: 207, tension_kn: uniform(r, 500, 4000), k_fj_knm_deg: uniform(r, 10, 200), theta_deg: uniform(r, 1, 12),
    };
  },
  // A stiffer joint takes less of the rotation and puts more moment into the pipe; more tension stiffens the pipe.
  dirs: {
    k_fj_knm_deg: ['-theta_fj_deg', '+m_0_knm', '+phi_0_deg'],
    tension_kn: ['+k_sj_knm_deg', '+k_inf_knm_deg'],
  },
  scale: [],
};
