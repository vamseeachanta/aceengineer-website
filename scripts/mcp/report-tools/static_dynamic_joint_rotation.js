'use strict';

// Report entries for static_dynamic_joint_rotation (format in README.md).
module.exports = {
  labels: {
    wt_top_m: ['Stress-joint wall over the top length', 't_top', 'm'],
    l1_m: ['Constant-wall top length', 'L_1', 'm'],
    l_m: ['Stress-joint length', 'L', 'm'],
    taper_k_per_m: ['Parabolic taper coefficient', 'k', '1/m'],
    k_0_knm_deg: ['Joint stiffness of the global analysis', 'k_0', 'kN·m/deg'],
    theta_s_deg: ['Pseudo-static rotation from the global analysis', 'θ_s', 'deg'],
    theta_d_deg: ['Dynamic rotation from the global analysis', 'θ_d', 'deg'],
    table_deg: ['Joint table rotations', 'θ_i', 'deg'],
    table_knm_deg: ['Joint table secant stiffness', 'k_i', 'kN·m/deg'],
    k_pre_knm_deg: ['Joint stiffness of the 10 deg pre-run', 'k_pre', 'kN·m/deg'],
    k_riser_knm_deg: ['Stress joint plus riser stiffness used', 'K', 'kN·m/deg'],
    k_s_knm_deg: ['Pseudo-static joint stiffness, k(θ_n)', 'k_s', 'kN·m/deg'],
    theta_s_mod_deg: ['Corrected pseudo-static rotation', 'θ_s′', 'deg'],
    m_s_knm: ['Pseudo-static joint moment', 'M_s', 'kN·m'],
    theta_d_mod_deg: ['Corrected dynamic rotation', 'θ_d′', 'deg'],
    k_d_knm_deg: ['Joint stiffness at the dynamic rotation', 'k(θ_d′)', 'kN·m/deg'],
    m_d_knm: ['Dynamic joint moment', 'M_d', 'kN·m'],
    theta_fj_deg: ['Rotation taken by the joint', 'θ_fj', 'deg'],
    m_fj_knm: ['Joint moment', 'M_fj', 'kN·m'],
    k_sec_knm_deg: ['Joint secant stiffness', 'k_sec', 'kN·m/deg'],
    pipe_rotation_deg: ['Pipe rotation, M_fj/K', 'φ', 'deg'],
    theta_total_deg: ['Total top rotation', 'θ', 'deg'],
    profile_k_sj_knm_deg: ['Profile stress joint plus riser stiffness', 'K_sj', 'kN·m/deg'],
    profile_m_0_knm: ['Profile moment at the joint', 'M_0', 'kN·m'],
    profile_theta_fj_deg: ['Profile joint rotation', 'θ_fj,p', 'deg'],
    profile_m_l_knm: ['Profile moment at the end of the taper', 'M(L)', 'kN·m'],
    profile_phi_0_deg: ['Profile pipe rotation at the joint', 'φ_0', 'deg'],
  },
  plot: ({ q }) => ({
    checked: i => `Non-linear joint correction of ${q(i, 'theta_s_deg')} static and ${q(i, 'theta_d_deg')} dynamic rotation from a ${q(i, 'k_0_knm_deg')} global joint`,
    still: 'the supplier stiffness data itself, stress-joint stresses and fatigue',
    limit: { none: 'No limit is an input: the tool returns corrected rotations and moments, not a check.' },
    sweep: { input: 'theta_d_deg', span: [0.5, 1.2], y: 'm_fj_knm' },
  }),
  answer: (i, r, n) => `The corrected rotations are ${n(r.theta_s_mod_deg)} deg pseudo-static and ${n(r.theta_d_mod_deg)} deg dynamic; `
    + `the joint moment is ${n(r.m_fj_knm)} kN·m at a secant stiffness of ${n(r.k_sec_knm_deg)} kN·m/deg.`,
};
