'use strict';

// Report entries for mudmat_vhm_capacity (format in README.md). Fields shared with mudmat_bearing_capacity use the shared entries.
module.exports = {
  labels: {
    moment_other_axis_knm: ['Moment reducing the length', 'M_L', 'kN·m'],
    torsion_knm: ['Torsion about the vertical axis', 'T', 'kN·m'],
    torsion_sliding_utilisation: ['Sliding utilisation under H and torsion, Dunne (2016)', 'U_HT', '—'],
    su_mudline_kpa: ['Undrained shear strength at the mudline', 's_u0', 'kPa'],
    su_gradient_kpa_per_m: ['Strength gradient', 'k', 'kPa/m'],
    roughness: ['Base roughness', 'r', '—'],
    skirt_side_resistance: ['Skirt side resistance included', '—', '—'],
    skirt_reaction_coefficient: ['Skirt reaction coefficient', 'K_ru', '—'],
    resistance_factors: ['Resistance factors from the caller', '—', '—'],
    bearing: ['Bearing resistance factor', 'γ_b', '—'],
    sliding: ['Sliding resistance factor', 'γ_s', '—'],
    skirt_resistance_kn: ['Skirt side resistance', 'ΔH', 'kN'],
    eccentricity_ratio_b: ['Eccentricity ratio along B', 'e_B / B', '—'],
    eccentricity_ratio_l: ['Eccentricity ratio along L', 'e_L / L', '—'],
    bearing_utilisation_factored: ['Factored bearing utilisation', 'γ_b V / V_ult', '—'],
    sliding_utilisation_factored: ['Factored sliding utilisation', 'γ_s H / H_ult', '—'],
    factored_pass_fail: ['Status with the caller factors', '—', '—'],
    resistance_factor_source: ['Source of the factors', '—', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Mudmat ${q(i, 'width_b_m')} by ${q(i, 'length_l_m')} under ${q(i, 'vertical_load_kn')}`,
    still: 'the soil profile against the site investigation, the resistance factors of the code edition and the settlement',
    // A limit only with caller factors: the factored utilisations against 1.
    limit: ['bearing', 'sliding'].map(check => ({
      name: `Factored ${check} utilisation`, value: (i, r) => r[`${check}_utilisation_factored`] ?? null,
      limitName: '1 with the caller factors', limit: i => (i.resistance_factors ? 1 : null), unit: '—',
    })),
    sweep: { input: 'vertical_load_kn', span: [0.8, 1.2], y: 'bearing_utilisation' },
  }),
  answer: (i, r, n) => {
    const status = r.factored_pass_fail ? `; with the caller factors the status is ${r.factored_pass_fail}` : '';
    if (r.governing_check.startsWith('overturning')) return `No utilisation ratio is given: ${r.governing_check}${status}.`;
    if (r.bearing_utilisation === null) {
      return `The base slides: no bearing utilisation ratio is given, and the sliding utilisation ratio is ${n(r.sliding_utilisation)}${status}.`;
    }
    return `The bearing utilisation ratio is ${n(r.bearing_utilisation)} and the sliding utilisation ratio ${n(r.sliding_utilisation)}; `
      + `${r.governing_check} governs${status}.`;
  },
};
