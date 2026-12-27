'use strict';

// Property spec for tug_rom31_current_factor; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented berths: draft 3 to 25 m, depth/draft 1.5 to 6, inside the digitised Table 4.2 graph.
  cases: r => {
    const draft = uniform(r, 3, 25);
    return { water_depth_m: draft * uniform(r, 1.5, 6), draft_m: draft };
  },
  // Table 4.2: C_CT falls as the water deepens against the draft.
  dirs: {
    water_depth_m: ['-c_ct', '+depth_draft_ratio'],
    draft_m: ['+c_ct', '-depth_draft_ratio'],
  },
  // Only the ratio enters: depth and draft scaled together leave C_CT unchanged.
  scale: [
    { by: { water_depth_m: 2, draft_m: 2 }, expect: { depth_draft_ratio: 1, c_ct: 1 } },
  ],
};
