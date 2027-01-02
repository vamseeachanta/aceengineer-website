'use strict';

// Report entries for tug_push_alongside (format in README.md).
module.exports = {
  labels: {
    length_m: ['Length', 'L', 'm'],
    wind_m_s: ['Wind speed', 'V_w', 'm/s'],
    wind_area_m2: ['Lateral windage area', 'A_L,w', 'm^2'],
    wind_cy: ['Wind lateral force coefficient', 'Cy,w', '-'],
    wind_cn: ['Wind yaw moment coefficient', 'Cn,w', '-'],
    cur_m_s: ['Current speed', 'V_c', 'm/s'],
    cur_area_m2: ['Underwater lateral area', 'A_L,c', 'm^2'],
    cur_cy: ['Current lateral force coefficient', 'Cy,c', '-'],
    cur_cn: ['Current yaw moment coefficient', 'Cn,c', '-'],
    fwd_m: ['Forward tug distance forward of midships', 'x_fwd', 'm'],
    // A positive distance; the equation uses the signed position x_aft = -d_aft (forward positive).
    aft_m: ['Aft tug distance aft of midships', 'd_aft', 'm'],
    bollard_tf: ['Bollard pull per tug', 'BP', 'tf'],
    push_frac: ['Push fraction of bollard pull', 'k', '-'],
    n_fwd: ['Tugs at the forward position', 'n_fwd', '-'],
    n_aft: ['Tugs at the aft position', 'n_aft', '-'],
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
    minimum_wind_speed_m_s: ['Minimum wind speed for the fleet (push at both positions)', 'V_min', 'm/s'],
    limiting_wind_speed_m_s: ['Limiting wind speed for the fleet', 'V_lim', 'm/s'],
  },
  plot: ({ q }) => ({
    checked: i => `Push needed at the forward tug position in ${q(i, 'wind_m_s')} beam wind`,
    still: 'the wind and current coefficients from a published source, the push fraction of the tugs in the sea '
      + 'state, and the mooring and fender reactions',
    limit: { none: 'The push capacity per tug is an input; the tugs needed are counted against it.' },
    sweep: { input: 'wind_m_s', span: [0.5, 1.5], y: 'push_required_forward_tf' },
  }),
  // A negative share is a pull: give its magnitude and position, and no fleet size (the screen is push only).
  answer: (i, r, n) => {
    const fwd = r.push_required_forward_tf;
    const aft = r.push_required_aft_tf;
    if (fwd >= 0 && aft >= 0) {
      return `The forward position needs ${n(fwd)} tf of push and the aft position ${n(aft)} tf; at `
        + `${n(r.push_capacity_per_tug_tf)} tf of push per tug that is ${r.tugs_needed_total} tugs in all.`;
    }
    const part = (name, v) => `the ${name} position needs `
      + (v < 0 ? `a pull of ${n(-v)} tf` : `${n(v)} tf of push`);
    const text = `${part('forward', fwd)} and ${part('aft', aft)}`;
    return `${text[0].toUpperCase()}${text.slice(1)}. Pulling tugs are outside this push-only screen, so the `
      + 'fleet size cannot be established.';
  },
};
