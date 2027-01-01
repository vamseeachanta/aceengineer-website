'use strict';

// Report entries for fatigue_margin_screen (format in README.md).
module.exports = {
  labels: {
    stress_amplitude_mpa: ['Nominal alternating stress amplitude', 'σ_a,nom', 'MPa'],
    mean_stress_mpa: ['Nominal mean stress', 'σ_m,nom', 'MPa'],
    ultimate_strength_mpa: ['Ultimate tensile strength', 'S_ut', 'MPa'],
    endurance_limit_mpa: ['Uncorrected endurance limit', "S_e'", 'MPa'],
    yield_strength_mpa: ['Yield strength', 'S_y', 'MPa'],
    notch_sensitivity: ['Notch sensitivity', 'q', '—'],
    surface_and_size_factors: ['Marin factors', 'k_a … k_f', '—'],
    fatigue_strength_fraction: ['Fraction of Sut at 1e3 cycles', 'f', '—'],
    fatigue_stress_concentration_kf: ['Fatigue stress concentration factor', 'K_f', '—'],
    marin_product: ['Product of Marin factors', 'Π k', '—'],
    corrected_endurance_limit_mpa: ['Corrected endurance limit', 'S_e', 'MPa'],
    local_stress_amplitude_mpa: ['Local alternating stress', 'σ_a', 'MPa'],
    local_mean_stress_mpa: ['Local mean stress', 'σ_m', 'MPa'],
    factor_of_safety: ['Fatigue factors of safety', 'n', '—'],
    governing_criterion: ['Governing criterion', 'criterion', '—'],
    governing_factor_of_safety: ['Governing fatigue factor of safety', 'n_f', '—'],
    first_cycle_yield_factor_of_safety: ['First-cycle yield factor on fatigue stresses (Kf)', 'n_y', '—'],
    first_cycle_yield_criterion: ['First-cycle yield criterion', '—', '—'],
    elastic_peak_stress_mpa: ['Absolute elastic peak stress (Kt)', 'σ_peak', 'MPa'],
    elastic_peak_yield_factor_of_safety: ['Elastic peak yield factor of safety', 'n_peak', '—'],
    elastic_peak_yield_criterion: ['Elastic peak yield criterion', '—', '—'],
    basquin: ['Basquin S-N line', 'S_f = a N^b', '—'],
    equivalent_reversed_stress_mpa: ['Equivalent fully reversed stress (Goodman)', 'σ_rev', 'MPa'],
    infinite_life: ['Infinite life (σ_rev ≤ S_e)', 'infinite', '—'],
    life_cycles: ['Basquin life', 'N_f', 'cycles'],
    fatigue_strength_at_cycles_mpa: ['Fatigue strength at the required cycles', 'S_f(N)', 'MPa'],
    margin_of_safety: ['Margin of safety at the required cycles', 'MS', '—'],
    margin_criterion: ['Margin definition', 'MS', '—'],
    not_established: ['Not established', '—', '—'],
    ka: ['Marin surface factor', 'k_a', '—'],
    kb: ['Marin size factor', 'k_b', '—'],
    kc: ['Marin load factor', 'k_c', '—'],
    kd: ['Marin temperature factor', 'k_d', '—'],
    ke: ['Marin reliability factor', 'k_e', '—'],
    kf: ['Marin miscellaneous factor', 'k_f', '—'],
    goodman: ['Modified Goodman factor of safety', 'n_Goodman', '—'],
    gerber: ['Gerber factor of safety', 'n_Gerber', '—'],
    soderberg: ['Soderberg factor of safety', 'n_Soderberg', '—'],
    a_mpa: ['Basquin coefficient', 'a', 'MPa'],
    b: ['Basquin exponent', 'b', '—'],
    relation: ['Relation', 'relation', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Fatigue margin of an unwelded part at ${q(i, 'stress_amplitude_mpa')} alternating stress`,
    still: 'the material strengths and Marin factors from a cited source, the stress state and Kt, and whether the detail is welded',
    limit: { none: 'No target factor of safety is an input: the tool reports the factors, it does not judge them against a code.' },
    sweep: { input: 'mean_stress_mpa', span: [0.5, 1.5], y: 'equivalent_reversed_stress_mpa' },
  }),
  answer: (i, r, n) => `The governing fatigue factor of safety is ${n(r.governing_factor_of_safety)} (${r.governing_criterion}); `
    + (r.infinite_life
      ? 'the equivalent reversed stress is at or below the corrected endurance limit (infinite life on the S-N line); '
      : `the Basquin life is ${n(r.life_cycles)} cycles; `)
    + `the margin of safety at the required cycles is ${n(r.margin_of_safety)}.`,
};
