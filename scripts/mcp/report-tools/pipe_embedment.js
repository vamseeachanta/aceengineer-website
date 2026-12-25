'use strict';

// Report entries for pipe_embedment (format in README.md).
module.exports = {
  // diameter_m, submerged_weight_kn_per_m and friction_angle_deg use the shared entries.
  labels: {
    gamma_submerged_kn_per_m3: ['Soil submerged unit weight', "γ'", 'kN/m³'],
    drainage: ['Soil drainage condition', '—', '—'],
    su_mudline_kpa: ['Undrained shear strength at the mudline', 's_u0', 'kPa'],
    su_gradient_kpa_per_m: ['Strength gradient', 'k', 'kPa/m'],
    bending_stiffness_knm2: ['Pipe bending stiffness', 'EI', 'kN·m²'],
    lay_tension_kn: ['Effective lay tension at touchdown', 'T0', 'kN'],
    static_embedment_m: ['Static embedment', 'z_st', 'm'],
    static_z_over_d: ['Static embedment ratio', 'z_st / D', '—'],
    static_resistance_kn_per_m: ['Penetration resistance at the static embedment', 'Qv', 'kN/m'],
    as_laid_embedment_m: ['As-laid embedment with touchdown concentration', 'z_lay', 'm'],
    as_laid_z_over_d: ['As-laid embedment ratio', 'z_lay / D', '—'],
    as_laid_resistance_kn_per_m: ['Penetration resistance at the as-laid embedment', 'Qv', 'kN/m'],
    lay_factor: ['Touchdown lay factor', 'k_lay', '—'],
    minimum_lay_tension_kn: ['Lowest lay tension for the lay-factor form', 'T_min', 'kN'],
  },
  plot: ({ q }) => ({
    checked: i => `Embedment of a ${q(i, 'diameter_m')} pipe weighing ${q(i, 'submerged_weight_kn_per_m')} on ${i.drainage} soil`,
    still: 'the soil strength profile against the site investigation, the DNV-RP-F114 edition and clause, and dynamic lay effects',
    limit: { none: 'No limit is an input: the result is an embedment estimate, not a pass or fail.' },
    sweep: { input: 'submerged_weight_kn_per_m', span: [0.8, 1.2], y: 'static_embedment_m' },
  }),
  answer: (i, r, n) => `The static embedment is ${n(r.static_embedment_m)} m (z/D ${n(r.static_z_over_d)})`
    + (r.as_laid_embedment_m === null ? '.' : `; with the touchdown lay factor ${n(r.lay_factor)} the as-laid embedment is `
      + `${n(r.as_laid_embedment_m)} m.`),
};
