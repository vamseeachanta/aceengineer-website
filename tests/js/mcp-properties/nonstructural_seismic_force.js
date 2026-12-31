'use strict';

// Property spec for nonstructural_seismic_force; the format is in _helpers.js.
const { uniform, pick, notBelow, close } = require('./_helpers');

module.exports = {
  // Invented components across the ASCE 7-16 ranges: ap 1.0 to 2.5, Rp 1.0 to 12, Ip 1.0 or 1.5.
  cases: r => {
    const h = uniform(r, 3, 120);
    return {
      wp_kn: uniform(r, 0.5, 5000), sds: uniform(r, 0.1, 2.5), ap: pick(r, [1.0, 2.5]), rp: pick(r, [1.5, 2.5, 3.5, 6.0, 9.0, 12.0]),
      ip: pick(r, [1.0, 1.5]), z_m: uniform(r, -2, 1.2 * h), h_m: h,
    };
  },
  paths: [
    // A higher attachment cannot lower Fp.
    args => ({ args: { ...args, z_m: args.z_m + 0.1 * args.h_m }, check: (a, b) => notBelow(b.fp_kn, a.fp_kn) }),
    // Fp and Ev are proportional to Wp.
    args => ({
      args: { ...args, wp_kn: args.wp_kn * 2 },
      check: (a, b) => close(b.fp_kn, 2 * a.fp_kn, 1e-12) && close(b.fv_kn, 2 * a.fv_kn, 1e-12) && b.governing === a.governing,
    }),
    // Fp always lies within the two bounds.
    args => ({ args, check: (a, b) => notBelow(b.fp_kn, b.fp_min_kn) && notBelow(b.fp_max_kn, b.fp_kn) }),
  ],
};
