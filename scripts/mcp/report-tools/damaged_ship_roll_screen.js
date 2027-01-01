'use strict';

// Report entries for damaged_ship_roll_screen (format in README.md).
module.exports = {
  labels: {
    effective_radius_m: ['Effective roll radius of gyration, with added inertia', 'k_eff', 'm'],
    effective_inertia_kg_m2: ['Effective roll inertia, with added inertia', 'I_eff', 'kg m²'],
    wave_period_s: ['Regular wave period', 'T', 's'],
    floodwater: ['Floodwater surface', '—', '—'],
    slosh_damping_ratio: ['Floodwater sloshing damping ratio', 'ζ_s', '—'],
    damaged_gm_m: ['Damaged metacentric height, with static free surface', 'GM_d', 'm'],
    linear_limit_deg: ['Verified 10 % linear limit of GZ', 'φ_lin', '°'],
    limit_angle_deg: ['Range end or downflooding angle', 'φ_lim', '°'],
    encounter_period_s: ['Encounter period', 'T_e', 's'],
    sloshing_period_s: ['Floodwater sloshing period', 'T_s', 's'],
    linear_amplitude_deg: ['Linear roll amplitude', 'φ_a', '°'],
    linear_valid: ['Roll within the linear limit', '—', '—'],
    linear_band_deg: ['Linear roll over restoring 0.9 to 1.1 x GM', 'φ_band', '°'],
    harmonic_factor: ['Allowance for mean heel and higher harmonics', 'f_h', '—'],
    integrated_amplitude_deg: ['Integrated roll amplitude', 'φ_int', '°'],
    roll_amplitude_deg: ['Roll amplitude bound', 'φ', '°'],
    vanishing_angle_deg: ['Angle of vanishing stability', 'φ_v', '°'],
    range_end_deg: ['End of the available range', 'φ_end', '°'],
    margin_deg: ['Margin to the end of the range', 'Δφ', '°'],
    wave_moment_nm: ['Wave roll moment amplitude', 'M_w', 'N m'],
    floodwater_moment_nm: ['Moving floodwater roll moment amplitude', 'M_f', 'N m'],
    wave_share: ['Share of the wave moment', '—', '—'],
    floodwater_share: ['Share of the floodwater moment', '—', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Linear roll bound of the damaged ship in a ${q(i, 'wave_height_m')} regular wave`,
    still: 'the damaged GZ curve and large roll, progressive flooding, the floodwater inertia share and the '
      + 'damage stability rules',
    limit: {
      rows: [
        { name: 'Roll amplitude bound', value: (i, r) => r.roll_amplitude_deg, limitName: 'Verified linear limit',
          limit: (i, r) => r.linear_limit_deg, unit: '°' },
        { name: 'Roll amplitude bound', value: (i, r) => r.roll_amplitude_deg, limitName: 'Range end or downflooding angle',
          limit: (i, r) => (r.range_end_deg === null ? undefined : r.range_end_deg), unit: '°' },
      ],
    },
    sweep: { input: 'wave_height_m', span: [0.5, 1.5], y: 'roll_amplitude_deg' },
  }),
  // roll_amplitude_deg is a conservative bound, not the calculated roll; the share is undefined (null) when
  // both moments are zero, so no percentage is printed then.
  answer: (i, r, n) => `The roll amplitude bound is ${n(r.roll_amplitude_deg)} deg in this wave (calculated linear `
    + `roll ${n(r.linear_amplitude_deg)} deg)`
    + (r.floodwater_share === null ? '; with no roll moment, no floodwater share is stated.'
      : `; the moving floodwater gives ${n(100 * r.floodwater_share)} % of the roll moment.`),
};
