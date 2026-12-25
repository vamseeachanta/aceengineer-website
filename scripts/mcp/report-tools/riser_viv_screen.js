'use strict';

// Report entries for riser_viv_screen (format in README.md).
module.exports = {
  labels: {
    od_m: ['Pipe outside diameter', 'OD', 'm'],
    bore_m: ['Pipe bore', 'ID', 'm'],
    hydro_diameter_m: ['Hydrodynamic diameter', 'D', 'm'],
    mass_kg_m: ['Mass per length with contents and added mass', 'm', 'kg/m'],
    tension_kn: ['Effective tension', 'T', 'kN'],
    boundary: ['End conditions'],
    current_profile: ['Current profile'],
    depth_m: ['Depth along the riser from its top', 'z', 'm'],
    speed_m_s: ['Current speed at depth', 'U', 'm/s'],
    nu_m2_s: ['Kinematic viscosity', 'ν', 'm2/s'],
    mass_ratio: ['Mass ratio', 'm*'],
    damping: ['Structural damping ratio', 'ζ'],
    exposure: ['Share of the year with this current', 'p'],
    dff: ['Design fatigue factor', 'DFF'],
    n_modes: ['Modes checked', 'n', 'modes'],
    modal_stress_mpa: ['Unit modal stress at A/D = 1', 'σ_1', 'MPa'],
    sn_class: ['DNV-RP-C203 detail class'],
    sn_env: ['S-N environment'],
    power_in: ['Power-in length cut-off', 'f_p'],
    screening_pass_fail: ['Screening outcome'],
    escalation_required: ['Escalation required'],
    escalation_rules: ['Escalation rules'],
    escalation_reason: ['Escalation reasons'],
    recommended_tool: ['Recommended analysis'],
    modes_checked: ['Modes checked', 'n', 'modes'],
    lock_in_count: ['Modes locked in', 'n_L', 'modes'],
    cf_lock_in_count: ['Modes locked in cross-flow', 'n_CF', 'modes'],
    il_lock_in_count: ['Modes locked in in-line', 'n_IL', 'modes'],
    il_lock_in_unassessed: ['In-line lock-in not assessed'],
    lock_in_modes: ['Locked-in modes'],
    critical_mode: ['First cross-flow locked mode', 'n_c'],
    critical_vr: ['Reduced velocity of that mode', 'V_r'],
    damage_rate_per_year: ['Damage per year', 'D/yr', '1/year'],
    life_years: ['Fatigue life of the screen', 'T_f', 'years'],
    required_life_years: ['Design life × DFF', 'T_req', 'years'],
    dff_margin: ['Life over required life', 'T_f/T_req'],
    stability_parameter_ks: ['Stability parameter', 'K_s'],
    current_min_m_s: ['Lowest current speed', 'U_min', 'm/s'],
    current_max_m_s: ['Highest current speed', 'U_max', 'm/s'],
    reynolds_number: ['Reynolds number', 'Re'],
    strouhal_number: ['Strouhal number', 'St'],
    long_riser: ['Long-riser path result'],
    long_riser_pass_fail: ['Long-riser verdict at the stated cut-off'],
    long_riser_pass_fail_at_5_percent: ['Long-riser verdict at cut-off 0.05'],
    long_riser_pass_fail_at_20_percent: ['Long-riser verdict at cut-off 0.20'],
    length_over_diameter: ['Length over hydrodynamic diameter', 'L/D'],
    power_in_sensitivity: ['Long-riser results at cut-offs 0.05 and 0.20'],
    power_in_fraction: ['Power-in length cut-off', 'f_p'],
    counted_modes: ['Counted modes'],
    dominant_mode: ['Dominant mode', 'n_d'],
    unit_modal_stress_mpa: ['Unit modal stress of the dominant mode', 'σ_1', 'MPa'],
    a_over_d: ['Cross-flow amplitude over diameter', 'A/D'],
    stress_range_mpa: ['Stress range', 'S', 'MPa'],
    damage_share_of_allowable: ['Share of the allowable damage', 'D T_req'],
    modes: ['Modes'],
    mode: ['Mode', 'n'],
    natural_frequency_hz: ['Natural frequency', 'f_n', 'Hz'],
    vr_low: ['Lowest reduced velocity', 'V_r,lo'],
    vr_high: ['Highest reduced velocity', 'V_r,hi'],
    governing_vr: ['Governing reduced velocity', 'V_r'],
    cf_lock_in: ['Cross-flow lock-in'],
    il_lock_in: ['In-line lock-in'],
    cycles_per_year: ['Cycles per year', 'n', 'cycles'],
    damage_per_year: ['Damage per year of the mode', 'D/yr', '1/year'],
    power_in_length_fraction: ['Power-in length fraction', 'f'],
    power_in_u3: ['Power-in measure, integral of U^3', '∫U³dz', 'm4/s3'],
  },
  plot: ({ n, q, words }) => ({
    checked: i => `Vortex-induced vibration screen of a ${q(i, 'length_m')} riser, ${words(i.boundary)}, ${i.power_in === undefined ? 'short path' : 'long-riser path'}`,
    checks: ['the multi-mode response', 'in-line VIV', 'the fatigue of the riser by a detailed analysis, which a screen does not replace'],
    limit: [{
      name: 'Fatigue life of the screen', value: (i, r) => r.life_years, limitName: 'design life × DFF', limit: (i, r) => r.required_life_years,
      unit: 'years', minimum: true, absent: 'The screen escalates or finds no damage, so it states no life to compare.',
    }],
    sweep: { input: 'design_life_years', span: [0.5, 2], y: 'required_life_years' },
  }),
  answer: (i, r, n) => {
    const ratio = r.dff_margin !== null && r.dff_margin !== undefined
      ? `the ratio of the screen life to the required life is ${n(r.dff_margin)}`
      : r.long_riser && r.long_riser.damage_share_of_allowable !== null
        ? `the ratio of the damage of the dominant mode ${r.long_riser.dominant_mode} to the allowable is ${n(r.long_riser.damage_share_of_allowable)}`
        : 'no damage ratio is established';
    // The word for a cleared riser is 'clears': a report with any verdict short of a pass carries no PASS.
    const outcome = { pass: 'clears the riser', fail: 'finds the cross-flow life below the required life', escalate: 'escalates' }[r.screening_pass_fail]
      || `reads ${r.screening_pass_fail}`;
    return `The screen ${outcome}${r.escalation_rules && r.escalation_rules.length ? ` (${r.escalation_rules.join(', ')})` : ''}; ${ratio}.`;
  },
};
