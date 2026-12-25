'use strict';

// Report entries for stress_joint_profile (format in README.md).
module.exports = {
  labels: {
    wt_top_m: ['Stress-joint wall over the top length', 't_top', 'm'],
    l1_m: ['Constant-wall top length', 'L_1', 'm'],
    l_m: ['Stress-joint length', 'L', 'm'],
    taper_k_per_m: ['Parabolic taper coefficient', 'k', '1/m'],
    steps_m: ['Grid step lengths h1, h2, h3', 'h', 'm'],
    k_fj_knm_deg: ['Joint rotational stiffness', 'k_fj', 'kN·m/deg'],
    theta_deg: ['Total top rotation', 'θ', 'deg'],
    k_sj_knm_deg: ['Stiffness of the stress joint plus riser', 'K_sj', 'kN·m/deg'],
    k_inf_knm_deg: ['Far-end tensioned-beam stiffness', 'K_∞', 'kN·m/deg'],
    theta_fj_deg: ['Rotation taken by the joint', 'θ_fj', 'deg'],
    phi_0_deg: ['Pipe rotation at the joint', 'φ_0', 'deg'],
    m_0_knm: ['Moment at the joint', 'M_0', 'kN·m'],
    m_l_knm: ['Moment at the end of the taper', 'M(L)', 'kN·m'],
    phi_l_deg: ['Rotation at the end of the taper', 'φ(L)', 'deg'],
    v_0_kn: ['Shear at the joint, T sin φ_0', 'V_0', 'kN'],
    phi_n_deg: ['Rotation at the far end', 'φ_N', 'deg'],
    z_n_m: ['Far end of the grid', 'z_N', 'm'],
    nodes: ['Grid nodes', 'n', '—'],
    residual_deg: ['Closure residual', 'r', 'deg'],
  },
  plot: ({ q }) => ({
    checked: i => `Rotation share between a ${q(i, 'k_fj_knm_deg')} flex joint and the stress joint below it at ${q(i, 'theta_deg')}`,
    still: 'a non-linear joint stiffness, stress-joint stresses and fatigue',
    limit: { none: 'No limit is an input: the tool returns the rotation share and moments, not a check.' },
    sweep: { input: 'k_fj_knm_deg', span: [0.5, 2], y: 'm_0_knm' },
  }),
  answer: (i, r, n) => `The joint takes ${n(r.theta_fj_deg)} deg of the ${n(i.theta_deg)} deg rotation; the moment at the joint is `
    + `${n(r.m_0_knm)} kN·m and the stress joint plus riser stiffness is ${n(r.k_sj_knm_deg)} kN·m/deg.`,
};
