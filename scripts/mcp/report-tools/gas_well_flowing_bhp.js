'use strict';

// Report entries for gas_well_flowing_bhp (format in README.md).
module.exports = {
  labels: {
    gas_sg: ['Gas specific gravity (air = 1)', 'γ_g', '—'],
    tubing_id_in: ['Tubing inside diameter', 'd', 'in'],
    rel_roughness: ['Relative roughness', 'ε/d', '—'],
    md_ft: ['Measured depth of the tubing', 'L', 'ft'],
    whp_psia: ['Flowing wellhead pressure', 'p_hf', 'psia'],
    wht_f: ['Wellhead temperature', 'T_hf', '°F'],
    bht_f: ['Bottom-hole temperature', 'T_wf', '°F'],
    rate_mmscfd: ['Gas rate', 'q', 'MMscf/d'],
    pwf_atz_psia: ['Flowing bottom-hole pressure, average T-z', 'p_wf,ATZ', 'psia'],
    pwf_cs_psia: ['Flowing bottom-hole pressure, Cullender-Smith', 'p_wf,CS', 'psia'],
    pmf_cs_psia: ['Mid-depth pressure, Cullender-Smith', 'p_mf', 'psia'],
    ppc_psia: ['Pseudo-critical pressure (Standing)', 'P_pc', 'psia'],
    tpc_r: ['Pseudo-critical temperature (Standing)', 'T_pc', '°R'],
    f_moody: ['Fully rough Moody friction factor', 'f', '—'],
    t_avg_r: ['Mean temperature', 'T̄', '°R'],
    z_avg: ['z-factor at the mean temperature and pressure', 'z̄', '—'],
    s: ['Elevation exponent', 's', '—'],
    i_hf: ['Cullender-Smith integrand at the wellhead', 'I_hf', '—'],
    i_mf: ['Cullender-Smith integrand at mid-depth', 'I_mf', '—'],
    i_wf: ['Cullender-Smith integrand at the bottom', 'I_wf', '—'],
    z_wf: ['z-factor at the bottom', 'z_wf', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Flowing bottom-hole pressure of a dry-gas well, ${q(i, 'md_ft')} of ${q(i, 'tubing_id_in')} tubing at ${q(i, 'rate_mmscfd')}`,
    still: 'the published sources of both methods, liquid loading, and the well test data',
    limit: { none: 'No limit is an input: the tool returns pressures, not a check.' },
    sweep: { input: 'rate_mmscfd', span: [0.5, 1.5], y: 'pwf_cs_psia' },
  }),
  answer: (i, r, n) => `The flowing bottom-hole pressure is ${n(r.pwf_cs_psia)} psia by Cullender-Smith and `
    + `${n(r.pwf_atz_psia)} psia by the average T-z method.`,
};
