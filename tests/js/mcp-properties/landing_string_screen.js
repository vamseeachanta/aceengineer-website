'use strict';

// Property spec for landing_string_screen; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Invented steel strings of 1 to 3 sections in seawater-like annulus fluid.
  cases: r => {
    const n = 1 + Math.floor(r() * 3);
    return {
      sections: Array.from({ length: n }, () => {
        const od = pick(r, [0.127, 0.1397, 0.168275]);
        return {
          od_m: od, wall_m: uniform(r, 0.008, 0.02), length_m: uniform(r, 100, 1500),
          steel_kg_m3: 7850, modulus_pa: 2.07e11,
        };
      }),
      payload_n: uniform(r, 0, 5e5),
      bore_kg_m3: uniform(r, 1000, 1600),
      annulus_kg_m3: uniform(r, 1020, 1300),
      bore_pressure_pa: uniform(r, 0, 3e7),
      overpull_n: uniform(r, 0, 5e5),
      g_m_s2: 9.80665,
    };
  },
  // More payload or overpull raises the hook load and the stretch; a heavier annulus fluid lowers the hook load.
  dirs: {
    payload_n: ['+hook_load_n', '+axial_stretch_m'],
    overpull_n: ['+hook_load_n', '+axial_stretch_m'],
    annulus_kg_m3: ['-hook_load_n'],
  },
  paths: [
    // Payload and overpull enter only as their sum at the string bottom.
    args => ({
      args: { ...args, payload_n: args.payload_n + args.overpull_n, overpull_n: 0 },
      check: (a, b) => Math.abs(b.hook_load_n - a.hook_load_n) <= 1e-9 * Math.max(1, Math.abs(a.hook_load_n)),
    }),
    // Doubling every modulus halves the stretch and leaves the forces.
    args => ({
      args: { ...args, sections: args.sections.map(s => ({ ...s, modulus_pa: s.modulus_pa * 2 })) },
      check: (a, b) => Math.abs(b.axial_stretch_m * 2 / a.axial_stretch_m - 1) < 1e-12
        && Math.abs(b.hook_load_n - a.hook_load_n) <= 1e-9 * Math.max(1, Math.abs(a.hook_load_n)),
    }),
  ],
};
