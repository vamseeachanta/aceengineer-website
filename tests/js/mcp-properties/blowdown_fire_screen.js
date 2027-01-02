'use strict';

// Property spec for blowdown_fire_screen; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented steel walls of 5 to 30 mm (od at least 20 wall thicknesses) in fires of 50 to 350 kW/m2, blowing down from 5 to 15 MPa to a fifth in 300 s.
  cases: r => {
    const p0 = uniform(r, 5, 15);
    return {
      q_kw_m2: uniform(r, 50, 350),
      wt_m: uniform(r, 0.005, 0.03),
      od_m: uniform(r, 0.6, 3),
      rho_kg_m3: 7850,
      cp_j_kg_k: 500,
      k_w_m_k: 45,
      alpha: uniform(r, 0.5, 1),
      eps: uniform(r, 0, 0.9),
      h_w_m2_k: uniform(r, 0, 50),
      wall_c: 20,
      sink_c: 20,
      p0_mpa: p0,
      p_curve: [[0, p0], [300, p0 / 5]],
      s_curve: [[0, 450], [400, 380], [700, 120], [1500, 5]],
      delay_s: uniform(r, 0, 300),
      fire_s: 1800,
    };
  },
  dirs: {},
  paths: [
    // A stronger fire heats the wall faster, so a wall that ruptures does so no later.
    args => ({
      args: { ...args, q_kw_m2: args.q_kw_m2 * 1.5 },
      check: (a, b) => a.status !== 'rupture' || (b.status === 'rupture' && b.time_to_rupture_s <= a.time_to_rupture_s + 1e-9),
    }),
    // The hoop stress at the stop is the thin-wall form of the pressure at the stop.
    args => ({
      args,
      check: (a, b) => b.at_stop === null || Math.abs(b.at_stop.hoop_stress_mpa
        - b.at_stop.pressure_mpa * (args.od_m - args.wt_m) / (2 * args.wt_m))
        <= 1e-9 * Math.max(1, b.at_stop.hoop_stress_mpa),
    }),
  ],
};
