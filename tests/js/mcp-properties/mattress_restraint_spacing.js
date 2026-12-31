'use strict';

// Property spec for mattress_restraint_spacing; the format is in _helpers.js.
const { uniform, logUniform, pick } = require('./_helpers');

module.exports = {
  // Invented lines and mattresses: 100 N/m to 5 kN/m weight, loads up to twice it, mattresses 5 kN to 200 kN.
  cases: r => {
    const w = logUniform(r, 100, 5000);
    const wm = logUniform(r, 5, 200);
    return {
      line_h_n_per_m: uniform(r, 0, 2 * w),
      line_lift_n_per_m: uniform(r, 0, 1.5 * w),
      line_w_n_per_m: w,
      line_mu: uniform(r, 0.2, 1),
      mat_w_kn: wm,
      mat_h_kn: uniform(r, 0, 0.2 * wm),
      mat_lift_kn: uniform(r, 0, 0.5 * wm),
      mat_mu: uniform(r, 0.2, 1),
      safety_factor: uniform(r, 1, 2),
      spacing_m: logUniform(r, 1, 100),
      line_type: pick(r, ['pipeline', 'cable']),
    };
  },
  // More load or lift, a higher factor or a wider spacing cannot lengthen the spacing or lower the utilisation;
  // more weight or friction cannot shorten it. A null spacing (no mattress needed, or no restraint) is not compared.
  dirs: {
    line_h_n_per_m: ['-max_spacing_m', '+utilisation', 'v-pass_fail'],
    line_lift_n_per_m: ['-max_spacing_m', '+utilisation', 'v-pass_fail'],
    line_w_n_per_m: ['+max_spacing_m', '-utilisation', 'v+pass_fail'],
    line_mu: ['+max_spacing_m', '-utilisation', 'v+pass_fail'],
    mat_w_kn: ['+max_spacing_m', '-utilisation', 'v+pass_fail'],
    mat_h_kn: ['-max_spacing_m', '+utilisation', 'v-pass_fail'],
    mat_lift_kn: ['-max_spacing_m', '+utilisation', 'v-pass_fail'],
    mat_mu: ['+max_spacing_m', '-utilisation', 'v+pass_fail'],
    safety_factor: ['-max_spacing_m', '+utilisation', 'v-pass_fail'],
    spacing_m: ['+utilisation', 'v-pass_fail'],
  },
};
