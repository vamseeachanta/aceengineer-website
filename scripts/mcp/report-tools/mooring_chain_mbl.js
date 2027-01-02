'use strict';

// Report entries for mooring_chain_mbl (format in README.md).
module.exports = {
  labels: {
    grade: ['Chain grade', 'grade', '—'],
    diameter_mm: ['Nominal chain diameter', 'd', 'mm'],
    link_type: ['Link type', 'link', '—'],
    mbl_kn: ['Minimum breaking load', 'MBL', 'kN'],
    proof_load_kn: ['Proof load', 'PL', 'kN'],
    proof_to_mbl_ratio: ['Proof load over MBL', 'PL/MBL', '—'],
    mbl_constant: ['MBL constant', 'k_b', 'kN/mm²'],
    proof_constant: ['Proof load constant', 'k_p', 'kN/mm²'],
    mbl_formula: ['MBL formula, d in mm', 'MBL(d)', 'kN'],
    proof_formula: ['Proof load formula, d in mm', 'PL(d)', 'kN'],
  },
  plot: () => ({
    checked: i => `Class minimum breaking and proof load of ${i.diameter_mm} mm ${i.grade} ${i.link_type} chain`,
    still: 'the line tension against this MBL with the code safety factor, and the wear and corrosion allowance',
    limit: { none: 'No limit is an input: the tool gives the class load, it gives no verdict.' },
    sweep: { input: 'diameter_mm', span: [0.5, 1.5], y: 'mbl_kn' },
  }),
  primary: 'mbl_kn',
  answer: (i, r, n) => `The class minimum breaking load of ${i.diameter_mm} mm ${i.grade} ${i.link_type} chain is ${n(r.mbl_kn)} kN; `
    + `its proof load is ${n(r.proof_load_kn)} kN (IACS UR W22 Table 5).`,
};
