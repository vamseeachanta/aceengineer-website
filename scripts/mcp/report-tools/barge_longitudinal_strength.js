'use strict';

module.exports = {
  labels: {
    barge_breadth_m: ['Barge breadth', 'B', 'm'],
    barge_depth_m: ['Depth to deck', 'D', 'm'],
    section_elements: ['Longitudinal section elements'],
    'barge_longitudinal_strength.name': ['Plate or stiffener group'],
    'barge_longitudinal_strength.area_m2': ['Net section area', 'A', 'm²'],
    'barge_longitudinal_strength.z_m': ['Height above baseline', 'z', 'm'],
    i_self_m4: ['Own second moment of area', 'I₀', 'm⁴'],
    strips: ['Uniform load strips'],
    x_end_m: ['Strip end from aft', 'x', 'm'],
    weight_t_per_m: ['Weight per unit length', 'w', 't/m'],
    buoyancy_t_per_m: ['Buoyancy per unit length', 'b', 't/m'],
    rule_edition: ['Rule and edition supplied'],
    neutral_axis_m: ['Neutral axis above baseline', 'z₀', 'm'],
    inertia_m4: ['Second moment of area', 'I', 'm⁴'],
    sm_deck_m3: ['Deck section modulus', 'Z_d', 'm³'],
    sm_keel_m3: ['Bottom section modulus', 'Z_b', 'm³'],
    max_shear_t: ['Peak signed shear', 'V', 'tf'],
    x_max_shear_m: ['Peak shear from aft', 'x_V', 'm'],
    max_bending_moment_t_m: ['Peak signed bending moment', 'M', 'tf·m'],
    x_max_bending_moment_m: ['Peak moment from aft', 'x_M', 'm'],
    deck_stress_mpa: ['Deck stress magnitude', '|σ_d|', 'MPa'],
    bottom_stress_mpa: ['Bottom stress magnitude', '|σ_b|', 'MPa'],
    youngs_modulus_gpa: ['Elastic modulus supplied', 'E', 'GPa'],
    midship_x_m: ['Midship from aft', 'x_mid', 'm'],
    midship_deflection_m: ['Midship deflection from the end chord, hogging up', 'w_mid', 'm'],
    max_deflection_m: ['Largest signed deflection from the end chord', 'w_max', 'm'],
    x_max_deflection_m: ['Largest deflection from aft', 'x_w', 'm'],
    wave_height_m: ['Wave height, crest to trough', 'H', 'm'],
    wave_length_m: ['Wave length', 'λ', 'm'],
    wave_case: ['Load case'],
    mean_draft_m: ['Mean draft at midlength', 'T', 'm'],
    trim_slope: ['Trim slope', 'θ', '-'],
    min_draft_m: ['Least local draft', 'T_min', 'm'],
    max_draft_m: ['Greatest local draft', 'T_max', 'm'],
  },
  plot: ({ q }) => ({
    checked: i => (i.wave_case && i.wave_case !== 'still'
      ? `Longitudinal bending of a ${q(i, 'length_m')} box barge poised on a cosine wave (${i.wave_case})`
      : `Still-water longitudinal bending of a ${q(i, 'length_m')} barge`),
    still: 'the effective modulus at peak bending, local stresses, buckling, wave and dynamic loads beyond any wave case supplied, and the supplied allowable',
    limit: ['deck', 'bottom'].map(fibre => ({
      name: `Bending stress at the ${fibre}`, value: (i, r) => r[`${fibre}_stress_mpa`],
      limitName: 'supplied allowable', limit: i => i.allowable_stress_mpa, unit: 'MPa',
    })),
    sweep: { input: 'allowable_stress_mpa', span: [0.5, 1.5], y: 'utilisation' },
  }),
  answer: (i, r, n) => `Peak bending is ${n(r.max_bending_moment_t_m)} tf·m at ${n(r.x_max_bending_moment_m)} m `
    + `and peak shear is ${n(r.max_shear_t)} tf at ${n(r.x_max_shear_m)} m from aft. `
    + `Bending utilisation is ${n(r.utilisation)}.`,
};
