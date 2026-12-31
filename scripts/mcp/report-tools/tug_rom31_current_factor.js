'use strict';

// Report entries for tug_rom31_current_factor (format in README.md).
module.exports = {
  labels: {
    draft_m: ['Draft', 'T', 'm'],
    depth_draft_ratio: ['Water depth over draft', 'h/D', '—'],
    c_ct: ['Current pressure factor for depth/draft (ROM 4.2)', 'C_CT', '—'],
    c_ct_uncertainty: ['Reading uncertainty of C_CT (ROM 4.2 graph)', 'ΔC_CT', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `the ROM 3.1-99 beam current factor for a ${q(i, 'draft_m')} draft in ${q(i, 'water_depth_m')} of water`,
    still: 'verification of the assumed C_CT curve and deep-water value',
    limit: { none: 'No limit is an input: the tool returns C_CT for tug_rom31_beam_coefficients, not a check.' },
    sweep: { input: 'water_depth_m', span: [0.65, 3], y: 'c_ct' },
  }),
  answer: (i, r, n) => (r.c_ct === null
    ? `C_CT is not established at depth/draft ${n(r.depth_draft_ratio)}. The assumed curve starts at 1.2. The reported disagreement between the Table 4.2 text and graph is unverified.`
    : `The ROM 3.1-99 beam current factor C_CT is ${n(r.c_ct)} at depth/draft ${n(r.depth_draft_ratio)} (${r.status}).`),
};
