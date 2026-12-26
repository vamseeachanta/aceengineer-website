'use strict';

// Property spec for package_warpage_screen; the format is in _helpers.js.
const { uniform, logUniform, notBelow, close } = require('./_helpers');

module.exports = {
  // Invented stacks: 2 to 5 layers of plausible package materials, cooling or heating by up to 150 K, so twice dT keeps the sagitta defined.
  cases: r => {
    const n = 2 + Math.floor(r() * 4);
    const layers = Array.from({ length: n }, () => [uniform(r, 2, 30), logUniform(r, 2, 200), logUniform(r, 0.2, 1.5)]);
    const die = [uniform(r, 3, 20), uniform(r, 3, 20)];
    return {
      die_dims_mm: die,
      substrate_dims_mm: [die[0] + uniform(r, 0, 20), die[1] + uniform(r, 0, 20)],
      layer_cte_ppm_per_k: layers.map(x => x[0]),
      layer_moduli_gpa: layers.map(x => x[1]),
      layer_thicknesses_mm: layers.map(x => x[2]),
      reflow_delta_t_c: uniform(r, -150, 150),
    };
  },
  paths: [
    // Curvature is linear in dT: doubling dT doubles it.
    args => ({
      args: { ...args, reflow_delta_t_c: args.reflow_delta_t_c * 2 },
      check: (a, b) => close(b.curvature_1_m, 2 * a.curvature_1_m, 1e-9),
    }),
    // The substrate diagonal is at least the die diagonal here, so its warpage is not smaller.
    args => ({
      args,
      check: (a, b) => notBelow(b.warpage.substrate.warpage_um, b.warpage.die.warpage_um),
    }),
    // Reversing dT flips the convex side and keeps the warpage.
    args => ({
      args: { ...args, reflow_delta_t_c: -args.reflow_delta_t_c },
      check: (a, b) => close(b.curvature_1_m, -a.curvature_1_m, 1e-9) && close(b.warpage.substrate.warpage_um, a.warpage.substrate.warpage_um, 1e-9),
    }),
  ],
};
