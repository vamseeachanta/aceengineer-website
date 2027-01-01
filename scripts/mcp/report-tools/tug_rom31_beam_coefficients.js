'use strict';

// Report entries for tug_rom31_beam_coefficients (format in README.md).
module.exports = {
  labels: {
    loa_m: ['Overall length (yaw arm)', 'L', 'm'],
    superstructure: ['Superstructure position (ROM 4.1)', 'row', '—'],
    loading: ['Loading (ROM 4.1)', 'loading', '—'],
    c_ct: ['Current pressure factor for depth/draft (ROM 4.2)', 'C_CT', '—'],
    c_ct_status: ['Basis of C_CT: given, or assumed graph reading', 'basis', '—'],
    c_ct_uncertainty: ['Reading uncertainty of C_CT (ROM 4.2 graph)', 'ΔC_CT', '—'],
    depth_draft_ratio: ['Water depth over draft', 'h/D', '—'],
    lpp_m: ['Length between perpendiculars', 'L_pp', 'm'],
    wind_form_factor: ['Wind form factor (ROM 4.1)', 'C_VF', '—'],
    friction_coef: ['Hull friction coefficient (ROM 4.3)', 'C_r', '—'],
    cg_fwd_m: ['Centre of gravity forward of midships', 'x_g', 'm'],
    wind_cy_cvf_1_0: ['Beam wind force coefficient, C_VF = 1.0', 'C_y,w,low', '—'],
    wind_cy_cvf_1_3: ['Beam wind force coefficient, C_VF = 1.3', 'C_y,w,high', '—'],
    wind_cn_low: ['Beam wind yaw coefficient, lower K_ev row', 'C_n,w,low', '—'],
    wind_cn_high: ['Beam wind yaw coefficient, upper K_ev row', 'C_n,w,high', '—'],
    wind_kev: ['Wind eccentricity coefficient (ROM 4.1)', 'K_ev', '—'],
    cur_cy_new_hull: ['Beam current force coefficient, new hull C_r 0.001', 'C_y,c,low', '—'],
    cur_cy_in_service: ['Beam current force coefficient, in service C_r 0.004', 'C_y,c,high', '—'],
    cur_friction_part: ['Friction part of the current coefficient (ROM 4.3)', 'C_r A_TCF/A_LC', '—'],
    yaw_about: ['Yaw coefficients taken about', 'about', '—'],
    holding_load_factor: ['Holding safety coefficient (5.7.3 a), reported only', 'γ', '—'],
    air_density_kg_m3: ['ROM air density', 'ρ_a', 'kg/m³'],
  },
  plot: ({ q }) => ({
    checked: i => `ROM 3.1-99 beam wind and current coefficients of a ${q(i, 'lpp_m')} ship`,
    still: 'the C_CT value below depth/draft 1.2, a verified reading of the C_CT graph, the general-form wind coefficient and the tug push fractions',
    limit: { none: 'No limit is an input: the tool returns coefficients for tug_push_alongside, not a check.' },
    sweep: { input: 'c_ct', span: [1, 6], y: 'cur_cy' },
  }),
  answer: (i, r, n) => `The ROM 3.1-99 beam wind force coefficient is ${n(r.wind_cy)} on ${n(r.wind_area_m2)} m² and the beam `
    + `current force coefficient is ${n(r.cur_cy)} on ${n(r.cur_area_m2)} m² at C_CT ${n(r.c_ct)}.`,
};
