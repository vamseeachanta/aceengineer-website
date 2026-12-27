'use strict';

// Property spec for package_warpage_screen; the format is in _helpers.js.
const { uniform, logUniform, notBelow, close } = require('./_helpers');

module.exports = {
  // Invented stacks: 2 to 5 layers of made-up CTE, modulus and thickness; cooling or heating from the stress-free state.
  cases: r => {
    const n = 2 + Math.floor(r() * 4);
    const layers = Array.from({ length: n }, () => ({
      cte_ppm_per_k: uniform(r, 2, 30), modulus_gpa: logUniform(r, 2, 200), thickness_mm: logUniform(r, 0.03, 1.5),
    }));
    return { die_dims_mm: [uniform(r, 3, 25), uniform(r, 3, 25)], substrate_dims_mm: [uniform(r, 25, 60), uniform(r, 25, 60)],
      stack_layers: layers, reflow_delta_t_c: uniform(r, -250, 120) };
  },
  paths: [
    // Twice the temperature change doubles the curvature (linear thermoelasticity) and cannot lower the warpage.
    args => ({
      args: { ...args, reflow_delta_t_c: args.reflow_delta_t_c * 2 },
      check: (a, b) => close(b.curvature_1_m, 2 * a.curvature_1_m, 1e-9)
        && notBelow(b.warpage.substrate.warpage_um, a.warpage.substrate.warpage_um),
    }),
    // A longer diagonal on the same curvature cannot lower the warpage.
    args => ({
      args: { ...args, substrate_dims_mm: args.substrate_dims_mm.map(x => x * 1.1) },
      check: (a, b) => close(b.curvature_1_m, a.curvature_1_m, 1e-12)
        && notBelow(b.warpage.substrate.warpage_um, a.warpage.substrate.warpage_um),
    }),
  ],
};
