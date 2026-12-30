'use strict';

// Property spec for riser_viv_screen; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Invented risers: half long tensioned risers on the long-riser path, half short spans on the short path.
  cases: r => {
    const base = {
      youngs_modulus_mpa: 207000, nu_m2_s: uniform(r, 0.8e-6, 1.6e-6), mass_ratio: uniform(r, 0.5, 3), damping: uniform(r, 0.003, 0.1),
      exposure: uniform(r, 0.01, 1), design_life_years: uniform(r, 5, 50), dff: pick(r, [3, 10]),
      sn_class: pick(r, ['D', 'E', 'F', 'F1', 'F3']), sn_env: pick(r, ['air', 'seawater_cp', 'free_corrosion']),
    };
    if (r() < 0.5) {
      const od = uniform(r, 0.2, 0.6);
      return {
        ...base, length_m: uniform(r, 300, 2000), od_m: od, bore_m: od * uniform(r, 0.8, 0.95), hydro_diameter_m: od * uniform(r, 1, 2.5),
        mass_kg_m: uniform(r, 200, 1500), tension_kn: uniform(r, 500, 8000), boundary: 'pinned_pinned', n_modes: 120,
        current_profile: [{ depth_m: 0, speed_m_s: uniform(r, 0.3, 1.5) }, { depth_m: uniform(r, 100, 2000), speed_m_s: uniform(r, 0, 0.3) }],
        power_in: uniform(r, 0.05, 0.3),
      };
    }
    const od = uniform(r, 0.1, 0.6);
    return {
      ...base, length_m: uniform(r, 10, 60), od_m: od, bore_m: od * uniform(r, 0.8, 0.95), mass_kg_m: uniform(r, 50, 500), tension_kn: 0,
      boundary: pick(r, ['fixed_free', 'fixed_fixed', 'fixed_pinned', 'pinned_pinned']), n_modes: 8,
      current_speed_m_s: uniform(r, 0.1, 2), modal_stress_mpa: uniform(r, 1, 50),
    };
  },
  // A longer design life or a larger DFF raises the required life and never turns a fail or escalate into a pass.
  dirs: {
    design_life_years: ['+required_life_years', 'v-screening_pass_fail'],
    dff: ['+required_life_years', 'v-screening_pass_fail'],
  },
  // Doubling the unit modal stress on the short path doubles every stress range and leaves the lock-in pattern unchanged.
  paths: [
    args => ({
      args: args.modal_stress_mpa === undefined ? args : { ...args, modal_stress_mpa: args.modal_stress_mpa * 2 },
      check: (a, b) => args.modal_stress_mpa === undefined || JSON.stringify(a.lock_in_modes) === JSON.stringify(b.lock_in_modes)
        && a.modes.every((m, i) => (m.stress_range_mpa === null ? b.modes[i].stress_range_mpa === null
          : Math.abs(b.modes[i].stress_range_mpa - 2 * m.stress_range_mpa) <= 1e-9 * Math.max(1, m.stress_range_mpa))),
    }),
  ],
};
