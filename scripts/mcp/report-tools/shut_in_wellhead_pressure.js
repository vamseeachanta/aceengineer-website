'use strict';

// Report entries for shut_in_wellhead_pressure (format in README.md).
module.exports = {
  labels: {
    composition: ['Gas composition (normalised)', 'y', ''],
    N2: ['Nitrogen in the gas, mole fraction or percent', 'y_N2', ''],
    C1: ['Methane in the gas, mole fraction or percent', 'y_C1', ''],
    CO2: ['Carbon dioxide in the gas, mole fraction or percent', 'y_CO2', ''],
    C2: ['Ethane in the gas, mole fraction or percent', 'y_C2', ''],
    H2S: ['Hydrogen sulphide in the gas, mole fraction or percent', 'y_H2S', ''],
    C3: ['Propane in the gas, mole fraction or percent', 'y_C3', ''],
    iC4: ['Isobutane in the gas, mole fraction or percent', 'y_iC4', ''],
    nC4: ['Normal butane in the gas, mole fraction or percent', 'y_nC4', ''],
    iC5: ['Isopentane in the gas, mole fraction or percent', 'y_iC5', ''],
    nC5: ['Normal pentane in the gas, mole fraction or percent', 'y_nC5', ''],
    C6: ['Hexane in the gas, mole fraction or percent', 'y_C6', ''],
    p_bh_psia: ['Bottom-hole pressure', 'p_bh', 'psia'],
    t_bh_f: ['Bottom-hole temperature', 'T_bh', 'degF'],
    t_s_f: ['Surface temperature', 'T_s', 'degF'],
    tvd_ft: ['True vertical depth of the gas column', 'TVD', 'ft'],
    step_ft: ['Integration step', 'dz', 'ft'],
    wellhead_pressure_psia: ['Shut-in wellhead pressure', 'p_wh', 'psia'],
    tpc_corrected_r: ['Corrected pseudo-critical temperature', "T'pc", 'degR'],
    ppc_corrected_psia: ['Corrected pseudo-critical pressure', "P'pc", 'psia'],
    epsilon_r: ['Wichert-Aziz correction', 'eps', 'degR'],
    mw: ['Molecular weight', 'M', 'lb/lbmol'],
    gamma_g: ['Gas specific gravity (air = 1)', 'gamma_g', ''],
    z_bottom: ['Z factor at the bottom hole', 'Z_bh', ''],
    gradient_bottom_psi_ft: ['Gas gradient at the bottom hole', 'G_bh', 'psi/ft'],
    z_top: ['Z factor at the wellhead', 'Z_wh', ''],
    gradient_top_psi_ft: ['Gas gradient at the wellhead', 'G_wh', 'psi/ft'],
    column_steps: ['Column steps', 'n', ''],
  },
  plot: ({ q }) => ({
    checked: i => `Static real-gas column of ${q(i, 'tvd_ft')} from ${q(i, 'p_bh_psia')} at the bottom hole`,
    still: 'the gas composition against a laboratory analysis, the temperature profile, liquid in the column, and the references against the publications',
    limit: { none: 'No limit is an input: the tool returns the shut-in wellhead pressure, not a check against a rating.' },
    sweep: { input: 'p_bh_psia', span: [0.8, 1.2], y: 'wellhead_pressure_psia' },
  }),
  answer: (i, r, n) => `The shut-in wellhead pressure is ${n(r.wellhead_pressure_psia)} psia; Z is ${n(r.z_bottom)} at the bottom hole `
    + `and ${n(r.z_top)} at the wellhead.`,
};
