'use strict';

// Property spec for plate_anchor_design_check; the format is in _helpers.js.
const { uniform, logUniform, notBelow, close } = require('./_helpers');

module.exports = {
  // Invented anchors: Rs 500 to 20,000 kN, a dynamic share large enough that Ucy has a root in [0, 1].
  cases: r => {
    const mean = logUniform(r, 100, 5000);
    return {
      static_resistance_kn: logUniform(r, 500, 20000), mean_tension_kn: mean, dynamic_tension_kn: mean * uniform(r, 0.5, 2),
      limit_state: r() < 0.5 ? 'ULS' : 'ALS', consequence_class: r() < 0.5 ? 'CC1' : 'CC2',
      neqv: logUniform(r, 1, 50), ucy0: uniform(r, 0.7, 1.2), ocr: logUniform(r, 1, 10),
    };
  },
  paths: [
    // A larger static resistance raises Rd in proportion and leaves Ucy and Td unchanged.
    args => ({
      args: { ...args, static_resistance_kn: args.static_resistance_kn * 1.15 },
      check: (a, b) => close(b.design_resistance_kn, a.design_resistance_kn * 1.15)
        && close(b.cyclic_loading_factor_ucy, a.cyclic_loading_factor_ucy) && close(b.design_tension_kn, a.design_tension_kn),
    }),
    // A larger dynamic tension cannot lower the design tension.
    args => ({
      args: { ...args, dynamic_tension_kn: args.dynamic_tension_kn * 1.15 },
      check: (a, b) => notBelow(b.design_tension_kn, a.design_tension_kn),
    }),
    // Rd is Rs Ucy / gamma_m and the utilisation is Td / Rd.
    args => ({
      args,
      check: (a, b) => close(b.design_resistance_kn, args.static_resistance_kn * b.cyclic_loading_factor_ucy / b.gamma_m)
        && close(b.utilisation, b.design_tension_kn / b.design_resistance_kn),
    }),
  ],
};
