'use strict';

// Property spec for stiffened_caisson_installation; the format is in _helpers.js.
const { uniform, notBelow, close } = require('./_helpers');

module.exports = {
  // Invented caissons: D 3 to 12 m, t D/200 to D/100, z 0.5 to 3 D, clay 2 to 20 kPa at the mudline plus 0.5 to 3 kPa/m,
  // one stiffener 0.1 to 0.9 z above the tip, 0.05 to 0.15 m wide.
  cases: r => {
    const d = uniform(r, 3, 12);
    const z = uniform(r, 0.5, 3) * d;
    return {
      diameter_m: d, wall_thickness_m: d * uniform(r, 0.005, 0.01), penetration_m: z,
      su_dss_0_kpa: uniform(r, 2, 20), su_dss_k_kpa_m: uniform(r, 0.5, 3),
      su_av_0_kpa: uniform(r, 2, 20), su_av_k_kpa_m: uniform(r, 0.5, 3), alpha: uniform(r, 0.2, 1),
      nc_tip: uniform(r, 6, 9), nc_heave: uniform(r, 6.2, 9), gamma_kn_m3: uniform(r, 3, 9),
      weight_kn: uniform(r, 0, 5000), ring_heights_m: [uniform(r, 0.1, 0.9) * z],
      ring_width_m: uniform(r, 0.05, 0.15), ring_height_m: uniform(r, 0, 0.05),
      nc_ring: uniform(r, 6, 9), plug_stand_m: uniform(r, 0, 1) * z,
      self_weight_depth_m: uniform(r, 0, 1) * z,
    };
  },
  paths: [
    // A heavier anchor needs less underpressure; the allowable does not change.
    args => ({
      args: { ...args, weight_kn: args.weight_kn + 100 },
      check: (a, b) => notBelow(a.required_underpressure_kpa, b.required_underpressure_kpa)
        && close(a.allowable_underpressure_kpa, b.allowable_underpressure_kpa, 1e-12),
    }),
    // A plug that stands deeper leaves less inside wall in contact: the inside shear does not rise.
    args => ({
      args: { ...args, plug_stand_m: args.plug_stand_m * 1.5 },
      check: (a, b) => notBelow(a.inside_shear_kn, b.inside_shear_kn),
    }),
    // The resistance is the sum of the outside and inside shear, stiffener bearing and tip resistance.
    args => ({
      args,
      check: (a, b) => close(b.penetration_resistance_kn,
        b.outside_shear_kn + b.inside_shear_kn + b.stiffener_bearing_kn + b.tip_resistance_kn, 1e-12),
    }),
  ],
};
