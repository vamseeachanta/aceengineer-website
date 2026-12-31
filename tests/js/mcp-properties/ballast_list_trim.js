'use strict';

// Property spec for ballast_list_trim; the format is in _helpers.js.
const { logUniform, uniform, close, notBelow } = require('./_helpers');

const withTank = (args, change) => ({ ...args, tanks: [{ ...args.tanks[0], ...change }] });

module.exports = {
  // Invented box-like hulls of 5,000 t to 50,000 t with one full tank of 50 m3 to 1,000 m3 forward of the LCF,
  // off the centreline to starboard and below the KG (GM stays positive, MCT is not reduced).
  cases: r => ({
    hydrostatics: {
      displacement_t: logUniform(r, 5000, 50000), kg_m: uniform(r, 4, 8), tcg_m: 0, km_t_m: uniform(r, 9, 14),
      lcf_m: 50, mct_t_m_per_m: logUniform(r, 5000, 50000), tonnes_per_m_immersion: logUniform(r, 1000, 5000), lbp_m: 100,
    },
    tanks: [{ capacity_m3: logUniform(r, 50, 1000), density_t_m3: 1.025, cx_m: uniform(r, 60, 95), cy_m: uniform(r, 1, 8), cz_m: 2 }],
    fill_fractions: [1],
  }),
  paths: [
    // Doubling the tank doubles the ballast and the sinkage (TPM held at the reference draft).
    args => ({
      args: withTank(args, { capacity_m3: args.tanks[0].capacity_m3 * 2 }),
      check: (a, b) => close(b.steps[0].ballast_mass_t, 2 * a.steps[0].ballast_mass_t, 1e-12)
        && close(b.steps[0].sinkage_m, 2 * a.steps[0].sinkage_m, 1e-12),
    }),
    // Moving the tank further to starboard cannot lower the starboard list; further forward cannot lower the
    // trim by the head.
    args => ({
      args: withTank(args, { cy_m: args.tanks[0].cy_m * 1.5, cx_m: Math.min(100, args.tanks[0].cx_m * 1.05) }),
      check: (a, b) => notBelow(b.steps[0].list_deg, a.steps[0].list_deg)
        && notBelow(-b.steps[0].trim_change_m, -a.steps[0].trim_change_m),
    }),
  ],
};
