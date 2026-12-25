'use strict';

// Report entries for tug_push_alongside (format in README.md).
module.exports = {
  labels: {
    ship_length_m: ['Ship length', 'L', 'm'],
    wind_speed_m_s: ['Wind speed', 'V_w', 'm/s'],
    wind_area_m2: ['Lateral windage area', 'A_L,w', 'm^2'],
    wind_cy: ['Wind lateral force coefficient', 'Cy,w', '-'],
    wind_cn: ['Wind yaw moment coefficient', 'Cn,w', '-'],
    current_speed_m_s: ['Current speed', 'V_c', 'm/s'],
    current_area_m2: ['Underwater lateral area', 'A_L,c', 'm^2'],
    current_cy: ['Current lateral force coefficient', 'Cy,c', '-'],
    current_cn: ['Current yaw moment coefficient', 'Cn,c', '-'],
    tug_fwd_m: ['Forward tug distance forward of midships', 'x_fwd', 'm'],
    tug_aft_m: ['Aft tug distance aft of midships', 'x_aft', 'm'],
    bollard_pull_tf: ['Bollard pull per tug', 'BP', 'tf'],
    push_fraction: ['Push fraction of bollard pull', 'k', '-'],
    tugs_fwd: ['Tugs at the forward position', 'n_fwd', '-'],
    tugs_aft: ['Tugs at the aft position', 'n_aft', '-'],
    rho_air_kg_m3: ['Air density', 'rho_a', 'kg/m^3'],
    rho_water_kg_m3: ['Water density', 'rho_w', 'kg/m^3'],
    lateral_force_kn: ['Total lateral force', 'F', 'kN'],
    yaw_moment_kn_m: ['Yaw moment about midships', 'M', 'kN m'],
    wind_force_kn: ['Wind lateral force', 'Fw', 'kN'],
    current_force_kn: ['Current lateral force', 'Fc', 'kN'],
    push_capacity_per_tug_tf: ['Push capacity per tug', 'k BP', 'tf'],
    push_required_forward_tf: ['Push needed at the forward position', 'F_fwd', 'tf'],
    push_required_aft_tf: ['Push needed at the aft position', 'F_aft', 'tf'],
    tugs_needed_forward: ['Tugs needed forward'],
    tugs_needed_aft: ['Tugs needed aft'],
    utilisation_forward: ['Utilisation forward', 'u_fwd', '-'],
    utilisation_aft: ['Utilisation aft', 'u_aft', '-'],
    status_forward: ['Status forward'],
    status_aft: ['Status aft'],
    tugs_needed_total: ['Tugs needed in all'],
    limiting_wind_speed_m_s: ['Limiting wind speed for the fleet', 'V_lim', 'm/s'],
  },
  plot: ({ q }) => ({
    checked: i => `Push needed at the forward tug position in ${q(i, 'wind_speed_m_s')} beam wind`,
    still: 'the wind and current coefficients from a published source, the push fraction of the tugs in the sea '
      + 'state, and the mooring and fender reactions',
    limit: { none: 'The push capacity per tug is an input; the tugs needed are counted against it.' },
    sweep: { input: 'wind_speed_m_s', span: [0.5, 1.5], y: 'push_required_forward_tf' },
  }),
  answer: (i, r, n) => `The forward position needs ${n(r.push_required_forward_tf)} tf of push and the aft position `
    + `${n(r.push_required_aft_tf)} tf; at ${n(r.push_capacity_per_tug_tf)} tf of push per tug that is `
    + `${r.tugs_needed_total ?? 'not established'} tugs in all.`,
};
