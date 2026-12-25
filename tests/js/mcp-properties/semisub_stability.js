'use strict';

// Property spec for semisub_stability; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Invented four-column ring semisubmersibles, no tanks or compartments (those run in the golden cases).
  cases: r => {
    const c = uniform(r, 8, 16);
    const s = uniform(r, 50, 80);
    return { pontoon: pick(r, ['ring', 'twin']), columns_m: [c, c, s, s, 36], pontoon_m: [c, 8], draft_m: uniform(r, 14, 26), weight_t: uniform(r, 15000, 25000), kg_m: uniform(r, 10, 25), lcg_m: 0 };
  },
  dirs: { kg_m: ['-intact.gm_trans_m', '-intact.gm_long_m'], draft_m: ['+intact.displacement_t', '+ballast.required_t'], weight_t: ['-ballast.required_t'] },
};
