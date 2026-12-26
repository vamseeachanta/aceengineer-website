'use strict';

// Property spec for suction_caisson_installation; the format is in _helpers.js.
const { uniform, notBelow, close } = require('./_helpers');

module.exports = {
  // Invented caissons: D 3 to 12 m, t D/200 to D/100, z 0.5 to 3 D, clay 2 to 80 kPa.
  cases: r => {
    const d = uniform(r, 3, 12);
    const z = uniform(r, 0.5, 3) * d;
    return {
      diameter_m: d, wall_thickness_m: d * uniform(r, 0.005, 0.01), penetration_m: z,
      su_dss_avg_kpa: uniform(r, 2, 80), su_tip_avg_kpa: uniform(r, 2, 120), alpha: uniform(r, 0.2, 1),
      nc_tip: uniform(r, 6, 9), nc_heave: uniform(r, 6.2, 9), gamma_kn_m3: uniform(r, 3, 9),
      weight_kn: uniform(r, 0, 5000), self_weight_depth_m: uniform(r, 0, 1) * z,
    };
  },
  paths: [
    // A heavier anchor needs less underpressure; the allowable does not change.
    args => ({
      args: { ...args, weight_kn: args.weight_kn + 100 },
      check: (a, b) => notBelow(a.required_underpressure_kpa, b.required_underpressure_kpa)
        && close(a.allowable_underpressure_kpa, b.allowable_underpressure_kpa, 1e-12),
    }),
    // Stronger wall clay raises the resistance.
    args => ({
      args: { ...args, su_dss_avg_kpa: args.su_dss_avg_kpa * 1.5 },
      check: (a, b) => notBelow(b.penetration_resistance_kn, a.penetration_resistance_kn),
    }),
    // The resistance is the sum of side shear and tip resistance (A-1).
    args => ({ args, check: (a, b) => close(b.penetration_resistance_kn, b.side_shear_kn + b.tip_resistance_kn, 1e-12) }),
  ],
};
