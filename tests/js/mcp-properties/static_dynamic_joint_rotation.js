'use strict';

// Property spec for static_dynamic_joint_rotation; the format is in _helpers.js.
const { uniform } = require('./_helpers');

const TABLE_DEG = [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 3, 4, 6, 8, 10, 12, 15];

module.exports = {
  // Invented risers and power-law joint tables k = k_ref (theta/0.01)^-alpha; rotations well inside the table.
  cases: r => {
    const od = uniform(r, 0.2, 0.5);
    const wt = od * uniform(r, 0.06, 0.1);
    const l = uniform(r, 2, 5);
    const kRef = uniform(r, 50, 300);
    const alpha = uniform(r, 0.15, 0.35);
    return {
      od_m: od, wt_m: wt, wt_top_m: wt * uniform(r, 1.5, 2), l1_m: l * uniform(r, 0.05, 0.2), l_m: l, taper_k_per_m: 0,
      e_gpa: 207, tension_kn: uniform(r, 500, 4000), k_0_knm_deg: uniform(r, 20, 100),
      theta_s_deg: uniform(r, 1, 6), theta_d_deg: uniform(r, 0.5, 4), table_deg: TABLE_DEG,
      table_knm_deg: TABLE_DEG.map(th => kRef * (th / 0.01) ** -alpha),
    };
  },
  // A larger static or dynamic input rotation gives a larger corrected rotation and joint moment.
  dirs: {
    theta_s_deg: ['+theta_s_mod_deg', '+m_fj_knm'],
    theta_d_deg: ['+theta_d_mod_deg', '+m_fj_knm'],
  },
  scale: [],
};
