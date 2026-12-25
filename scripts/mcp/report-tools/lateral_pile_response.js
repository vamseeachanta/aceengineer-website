'use strict';

// Report entries for lateral_pile_response (format in README.md).
module.exports = {
  labels: {
    ei_kn_m2: ['Pile bending stiffness', 'EI', 'kN m²'],
    head_shear_kn: ['Horizontal load at the mudline', 'H', 'kN'],
    head_moment_kn_m: ['Moment at the mudline', 'M', 'kN m'],
    soil_method: ['p-y method', '—', '—'],
    layers: ['Soil layers', '—', '—'],
    top_m: ['Layer top below mudline', 'z_top', 'm'],
    bottom_m: ['Layer bottom below mudline', 'z_bot', 'm'],
    gamma_kn_m3: ['Effective unit weight', "γ'", 'kN/m³'],
    su_kpa: ['Undrained shear strength', 's_u', 'kPa'],
    eps50: ['Strain at half the maximum stress', 'ε50', '—'],
    j: ['Matlock empirical constant', 'J', '—'],
    c1: ['Sand coefficient', 'C1', '—'],
    c2: ['Sand coefficient', 'C2', '—'],
    c3: ['Sand coefficient', 'C3', '—'],
    k_kn_m3: ['Initial modulus of subgrade reaction', 'k', 'kN/m³'],
    head_displacement_m: ['Head displacement at the mudline', 'y0', 'm'],
    max_moment_kn_m: ['Peak bending moment', 'M_max', 'kN m'],
    max_moment_depth_m: ['Depth of the peak moment', 'z_Mmax', 'm'],
    iterations: ['Secant iterations used', 'n', '—'],
    residual_kn: ['Largest nodal force residual', 'r', 'kN'],
    force_balance_kn: ['Horizontal force balance', 'ΣF', 'kN'],
    moment_balance_kn_m: ['Moment balance about the mudline', 'ΣM', 'kN m'],
  },
  plot: ({ q }) => ({
    checked: i => `Lateral response of a ${q(i, 'diameter_m')} pile embedded ${q(i, 'embedded_length_m')} under ${q(i, 'head_shear_kn')} at the mudline`,
    still: 'the soil profile and p-y parameters against the site investigation, cyclic and group effects, scour and the design acceptance criteria',
    limit: { none: 'No limit is an input: the tool returns the response without an allowable displacement or a safety factor.' },
    sweep: { input: 'head_shear_kn', span: [0.5, 1.5], y: 'head_displacement_m' },
  }),
  answer: (i, r, n) => `The head displacement is ${n(r.head_displacement_m)} m and the peak bending moment `
    + `${n(r.max_moment_kn_m)} kN m at ${n(r.max_moment_depth_m)} m.`,
};
