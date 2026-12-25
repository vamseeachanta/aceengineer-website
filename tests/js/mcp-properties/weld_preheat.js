'use strict';

// Property spec for weld_preheat; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented C-Mn and low-alloy steels inside the CET composition range.
  cases: r => ({
    c_pct: uniform(r, 0.05, 0.25), mn_pct: uniform(r, 0.5, 1.8), cr_pct: uniform(r, 0, 0.5), mo_pct: uniform(r, 0, 0.3),
    v_pct: uniform(r, 0, 0.1), ni_pct: uniform(r, 0, 1), cu_pct: uniform(r, 0, 0.4), si_pct: uniform(r, 0.1, 0.5),
    plate_thickness_mm: uniform(r, 10, 90),
    heat_input_kj_per_mm: uniform(r, 0.5, 4),
    diffusible_hydrogen_ml_per_100g: uniform(r, 1, 20),
  }),
  // More carbon, thickness or hydrogen raises the preheat; more heat input lowers it (53 CET - 32 < 0 for CET < 0.6).
  dirs: {
    c_pct: ['+min_preheat_c', '+cet', '+ce_iiw', '+pcm'],
    plate_thickness_mm: ['+min_preheat_c'],
    diffusible_hydrogen_ml_per_100g: ['+min_preheat_c'],
    heat_input_kj_per_mm: ['-min_preheat_c'],
  },
  paths: [
    // Si enters Pcm only: CE(IIW), CET and the preheat stay.
    args => ({
      args: { ...args, si_pct: args.si_pct + 0.1 },
      check: (a, b) => b.cet === a.cet && b.ce_iiw === a.ce_iiw && b.min_preheat_c === a.min_preheat_c && b.pcm > a.pcm,
    }),
  ],
};
