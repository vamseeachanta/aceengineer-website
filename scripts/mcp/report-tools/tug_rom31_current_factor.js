'use strict';

// Report entries for tug_rom31_current_factor (format in README.md).
module.exports = {
  labels: {
    draft_m: ['Draft', 'T', 'm'],
    depth_draft_ratio: ['Water depth over draft', 'h/T', '—'],
    c_ct: ['Current pressure factor for depth/draft (ROM 4.2)', 'C_CT', '—'],
    c_ct_uncertainty: ['Reading uncertainty of C_CT', 'ΔC_CT', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `the ROM 3.1-99 beam current factor for a ${q(i, 'draft_m')} draft in ${q(i, 'water_depth_m')} of water`,
    still: 'the C_CT value below depth/draft 1.2, where the ROM text and graph disagree',
    limit: { none: 'No limit is an input: the tool returns C_CT for tug_rom31_beam_coefficients, not a check.' },
    sweep: { input: 'water_depth_m', span: [0.65, 3], y: 'c_ct' },
  }),
  answer: (i, r, n) => (r.c_ct === null
    ? `C_CT is not established at depth/draft ${n(r.depth_draft_ratio)}; the digitisation starts at 1.2 because the Table 4.2 text and graph disagree below that ratio (text 6.00 at 1.00, graph above 6.4 at 1.07).`
    : `The ROM 3.1-99 beam current factor C_CT is ${n(r.c_ct)} at depth/draft ${n(r.depth_draft_ratio)} (${r.status}).`),
};
