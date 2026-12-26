'use strict';

// Property spec for package_thermal_resistance_stack; the format is in _helpers.js.
const { uniform, logUniform, notBelow, close } = require('./_helpers');

module.exports = {
  // Invented stacks: 1 to 5 layers, junction side first, then up to two case-side layers; a stated or convection sink.
  cases: r => {
    const n = 1 + Math.floor(r() * 5);
    const caseSide = Math.min(n - 1, Math.floor(r() * 3));
    const layer_stack = Array.from({ length: n }, (_, i) => ({
      thickness_mm: logUniform(r, 0.02, 5), conductivity_w_mk: logUniform(r, 0.5, 400), area_mm2: logUniform(r, 50, 5000),
      ...(i >= n - caseSide ? { segment: 'case_to_sink' } : {}),
    }));
    const sink = r() < 0.5 ? { sink_rth_k_w: logUniform(r, 0.02, 5) }
      : { sink_h_w_m2k: logUniform(r, 5, 20000), sink_area_mm2: logUniform(r, 500, 200000) };
    return { die_power_w: logUniform(r, 1, 1000), layer_stack, ...sink, ambient_temp_c: uniform(r, -20, 60), tj_limit_c: uniform(r, 80, 150) };
  },
  paths: [
    // More power cannot lower the junction temperature; the resistances do not change.
    args => ({
      args: { ...args, die_power_w: args.die_power_w * 1.15 },
      check: (a, b) => notBelow(b.junction_temp_c, a.junction_temp_c) && close(b.theta_ja_k_w, a.theta_ja_k_w, 1e-12),
    }),
    // A thicker first layer cannot lower theta-JA.
    args => ({
      args: { ...args, layer_stack: args.layer_stack.map((x, i) => (i === 0 ? { ...x, thickness_mm: x.thickness_mm * 1.15 } : x)) },
      check: (a, b) => notBelow(b.theta_ja_k_w, a.theta_ja_k_w),
    }),
    // The shares of the layers and the sink sum to 1, and theta-JA is theta-JC + theta-CA.
    args => ({
      args,
      check: (a, b) => close(b.layers.reduce((s, x) => s + x.fraction_of_theta_ja, 0) + b.sink.fraction_of_theta_ja, 1, 1e-12)
        && close(b.theta_ja_k_w, b.theta_jc_k_w + b.theta_ca_k_w, 1e-12),
    }),
  ],
};
