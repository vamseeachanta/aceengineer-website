'use strict';

// Property spec for weld_preheat; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented C-Mn and low-alloy steels inside the CET method range.
  cases: r => ({
    c_pct: uniform(r, 0.06, 0.2),
    mn_pct: uniform(r, 0.6, 1.6),
    cr_pct: uniform(r, 0, 0.5),
    mo_pct: uniform(r, 0, 0.3),
    v_pct: uniform(r, 0, 0.08),
    ni_pct: uniform(r, 0, 1),
    cu_pct: uniform(r, 0, 0.3),
    si_pct: uniform(r, 0.1, 0.5),
    thickness_mm: uniform(r, 10, 90),
    heat_input_kj_mm: uniform(r, 0.5, 4),
    hd_ml_100g: uniform(r, 1, 20),
  }),
  // More carbon, more thickness or more hydrogen never lowers the preheat; carbon raises every carbon equivalent.
  // Q enters with the factor (53 CET - 32), negative over the CET range, so more heat input never raises it.
  dirs: {
    c_pct: ['+ce_iiw', '+pcm', '+cet', '+min_preheat_c'],
    thickness_mm: ['+min_preheat_c'],
    hd_ml_100g: ['+min_preheat_c'],
    heat_input_kj_mm: ['-min_preheat_c'],
    si_pct: ['+pcm', '+cet', '+ce_iiw'],
  },
  // The carbon equivalents depend on composition only.
  scale: [{ by: { thickness_mm: 1.1, hd_ml_100g: 1.2 }, expect: { ce_iiw: 1, pcm: 1, cet: 1 } }],
};
