'use strict';

// Report entries for compressor_stage_power (format in README.md).
module.exports = {
  labels: {
    rate_mmscfd: ['Gas rate', 'q', 'MMscf/d'],
    suction_t_f: ['Suction temperature', 'T_1', '°F'],
    suction_p_psia: ['Suction pressure', 'p_1', 'psia'],
    discharge_p_psia: ['Discharge pressure', 'p_2', 'psia'],
    gas_sg: ['Gas specific gravity (air = 1)', 'γ_g', '—'],
    k_ratio: ['Specific heat ratio cp/cv', 'k', '—'],
    reciprocating_efficiency: ['Overall efficiency of the reciprocating stage', 'E_o', '—'],
    base_t_f: ['Base temperature', 'T_b', '°F'],
    base_p_psia: ['Base pressure', 'p_b', 'psia'],
    tpc_linear_r: ['Pseudo-critical temperature (linear)', 'T_pc', '°R'],
    ppc_linear_psia: ['Pseudo-critical pressure (linear)', 'P_pc', 'psia'],
    z1: ['z-factor at suction (Hall-Yarborough)', 'z_1', '—'],
    cen_inlet_acfm: ['Inlet volume, centrifugal', 'q_1', 'ft³/min'],
    cen_ep_first: ['Polytropic efficiency, first estimate', 'E_p', '—'],
    cen_t2_first_f: ['Discharge temperature, first estimate', 'T_2,1', '°F'],
    cen_z2: ['z-factor at discharge', 'z_2', '—'],
    cen_inlet_corrected_acfm: ['Inlet volume corrected by z1/z_base', "q_1'", 'ft³/min'],
    cen_ep: ['Polytropic efficiency, corrected', "E_p'", '—'],
    cen_exponent: ['Polytropic exponent (k - 1)/(k E_p)', "x'", '—'],
    cen_t2_f: ['Discharge temperature, centrifugal', 'T_2', '°F'],
    cen_gas_hp: ['Gas power, centrifugal', 'Hp_g', 'hp'],
    cen_brake_hp: ['Brake power, centrifugal (gas power + 50 hp)', 'Hp_b', 'hp'],
    cen_poly_head_ft_lbf_lbm: ['Polytropic head', 'H_p', 'lbf·ft/lbm'],
    rec_hp_per_mmscfd: ['Power per MMscf/d, reciprocating', 'w', 'hp/(MMscf/d)'],
    rec_brake_hp: ['Brake power, reciprocating', 'Hp_b', 'hp'],
    rec_t2_f: ['Discharge temperature, reciprocating', 'T_2', '°F'],
    rec_t_avg_f: ['Mean temperature, reciprocating', 'T̄', '°F'],
    rec_cp_btu_lbmol_f: ['Specific heat at the mean temperature', 'c_p', 'Btu/(lbmol·°F)'],
    rec_heat_btu_d: ['Heat of compression, reciprocating', 'Q', 'Btu/d'],
  },
  plot: ({ q }) => ({
    checked: i => `Power of one gas compressor stage, ${q(i, 'rate_mmscfd')} from ${q(i, 'suction_p_psia')} to ${q(i, 'discharge_p_psia')}`,
    still: 'the published sources of the method, the vendor performance curve, and surge and rod-load limits',
    limit: { none: 'No limit is an input: the tool returns power, not a check.' },
    sweep: { input: 'discharge_p_psia', span: [0.8, 1.5], y: 'cen_brake_hp' },
  }),
  answer: (i, r, n) => `The stage needs ${n(r.cen_brake_hp)} hp brake power as a centrifugal machine and `
    + `${n(r.rec_brake_hp)} hp as a reciprocating machine.`,
};
