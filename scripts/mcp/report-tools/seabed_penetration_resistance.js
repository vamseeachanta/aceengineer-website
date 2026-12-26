'use strict';

// Report entries for seabed_penetration_resistance (format in README.md).
module.exports = {
  // su_mudline_kpa and su_gradient_kpa_per_m use the shared entries (symbol k for the gradient, rho in the paper).
  labels: {
    pipe_penetration_m: ['Penetration of the pipe invert below the mudline', 'z', 'm'],
    contact_diameter_m: ['Contact diameter', 'D', 'm'],
    su_mudline_kpa: ['Undrained shear strength at the mudline', 's_u0', 'kPa'],
    bearing_a: ['Bearing factor coefficient', 'a', '—'],
    bearing_b: ['Bearing factor exponent', 'b', '—'],
    k_max: ['Normalised maximum stiffness', 'K_max', '—'],
    bearing_factor: ['Bearing factor', 'N_c', '—'],
    ultimate_resistance_kn_per_m: ['Ultimate penetration resistance', 'P_u', 'kN/m'],
    resistance_kn_per_m: ['Initial-penetration resistance', 'P', 'kN/m'],
    secant_stiffness_kpa: ['Secant stiffness', 'P / z', 'kPa'],
  },
  plot: ({ q }) => ({
    checked: i => `Penetration resistance of a ${q(i, 'contact_diameter_m')} pipe at ${q(i, 'pipe_penetration_m')} into clay`,
    still: 'the shear strength profile and a, b and Kmax against the site investigation, and the uplift and repenetration modes',
    limit: { none: 'No limit is an input: the result is a resistance estimate, not a pass or fail.' },
    sweep: { input: 'pipe_penetration_m', span: [0.5, 1.5], y: 'resistance_kn_per_m' },
  }),
  answer: (i, r, n) => `At ${n(i.pipe_penetration_m)} m the initial-penetration resistance is ${n(r.resistance_kn_per_m)} kN/m `
    + `(ultimate ${n(r.ultimate_resistance_kn_per_m)} kN/m, Nc ${n(r.bearing_factor)}) and the secant stiffness ${n(r.secant_stiffness_kpa)} kPa.`,
};
