'use strict';

// Property spec for equipment_support_load_screen; the format is in _helpers.js.
const { uniform, notBelow, close } = require('./_helpers');

module.exports = {
  // Invented skids on two beams, seismic, wind or both.
  cases: r => {
    const span = uniform(r, 1, 12);
    const wind = r() < 0.5;
    return {
      equipment_weight_kn: uniform(r, 5, 2000), footprint_length_m: uniform(r, 0.1, 1) * span,
      beam_spacing_m: uniform(r, 0.5, 4), span_m: span, sds: r() < 0.8 ? uniform(r, 0, 2.5) : 0,
      importance_factor: r() < 0.5 ? 1.0 : 1.5, wind_speed_ms: wind ? uniform(r, 10, 70) : 0,
      attachment_height_ratio: uniform(r, 0, 1.2), ap: uniform(r, 1, 2.5), rp: uniform(r, 1.5, 12),
      cg_height_m: uniform(r, 0, 4), ...(wind ? { kz: uniform(r, 0.6, 1.4), kd: 0.85, cf: uniform(r, 0.8, 2), projected_area_m2: uniform(r, 0.5, 30) } : {}),
    };
  },
  paths: [
    // A heavier unit cannot lower the governing moment or the required Zx.
    args => ({
      args: { ...args, equipment_weight_kn: args.equipment_weight_kn * 1.2 + 1 },
      check: (a, b) => notBelow(b.governing_beam_moment_knm, a.governing_beam_moment_knm) && notBelow(b.required_zx_in3, a.required_zx_in3),
    }),
    // Zx required is Omega_b M / Fy: doubling Fy halves it.
    args => ({
      args: { ...args, fy_ksi: 100 },
      check: (a, b) => close(b.required_zx_in3 * 2, a.required_zx_in3, 1e-12),
    }),
    // Every shortlisted shape carries the moment.
    args => ({ args, check: (a, b) => b.shortlist.every(s => s.zx_in3 >= b.required_zx_in3) }),
  ],
};
