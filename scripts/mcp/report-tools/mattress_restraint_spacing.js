'use strict';

// Report entries for mattress_restraint_spacing (format in README.md).
module.exports = {
  labels: {
    line_h_n_per_m: ['Horizontal load on the line', 'H_l', 'N/m'],
    line_lift_n_per_m: ['Lift on the line', 'L_l', 'N/m'],
    line_w_n_per_m: ['Submerged weight of the line', 'W_l', 'N/m'],
    line_mu: ['Friction factor of the line on the seabed', 'mu_l', '—'],
    mat_w_kn: ['Submerged weight of one mattress', 'W_m', 'kN'],
    mat_h_kn: ['Horizontal load on one mattress', 'H_m', 'kN'],
    mat_lift_kn: ['Lift on one mattress', 'L_m', 'kN'],
    mat_mu: ['Friction factor of the mattress on the seabed', 'mu_m', '—'],
    spacing_m: ['Mattress centre spacing', 's', 'm'],
    line_type: ['Line type', '—', '—'],
    line_friction_n_per_m: ['Friction the line holds itself', 'f_l', 'N/m'],
    unrestrained_line_load_n_per_m: ['Load left on the line', 'q', 'N/m'],
    mattress_restraint_kn: ['Restraint of one mattress', 'R', 'kN'],
    transferred_line_uplift_n_per_m: ['Net line uplift carried by the mattresses', 'p', 'N/m'],
    mattress_normal_force_kn: ['Mattress normal force at the spacing', 'N', 'kN'],
    uplift_spacing_limit_m: ['Spacing at which the mattress lifts off', 's_lift', 'm'],
    max_spacing_m: ['Largest mattress centre spacing', 's_max', 'm'],
    mattress_sliding_margin: ['Mattress sliding margin', 'mu_m (W_m - L_m) / H_m', '—'],
    mattress_uplift_margin: ['Mattress uplift margin', 'W_m / L_m', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Mattress restraint against ${q(i, 'line_h_n_per_m')} of horizontal load on the line`,
    still: 'bending of the line between mattresses, pull-out, edge lift and roll-up, embedment, scour and the storm time history',
    limit: [
      { name: 'Mattress centre spacing', value: (i, r) => r.spacing_m, limitName: 'the largest spacing',
        limit: (i, r) => r.max_spacing_m, unit: 'm' },
    ],
    sweep: { input: 'line_h_n_per_m', span: [0.75, 2], y: 'max_spacing_m' },
  }),
  // Inputs as the tool accepts them (mcp-server/validate.js has checked them); the result is the tool's own.
  answer: (i, r, n) => {
    if (r.unrestrained_line_load_n_per_m === 0 && r.transferred_line_uplift_n_per_m === 0 && r.pass_fail === 'FAIL') {
      return i.mat_w_kn > i.mat_lift_kn
        ? `The line needs no restraint. The mattress slides under its own load, which exceeds friction by ${n(-r.mattress_restraint_kn)} kN.`
        : 'The line needs no restraint. The mattress has no positive normal force.';
    }
    const at = r.utilisation === null
      ? '; no spacing was given, so no spacing ratio is stated'
      : `; at ${n(r.spacing_m)} m the ratio of spacing to largest spacing is ${n(r.utilisation)}`;
    const lift = r.mattress_normal_force_kn !== null && r.mattress_normal_force_kn <= 0
      ? `, and the line's uplift lifts the mattress off (normal force ${n(r.mattress_normal_force_kn)} kN)` : '';
    if (r.max_spacing_m === null) {
      return r.unrestrained_line_load_n_per_m === 0 && r.transferred_line_uplift_n_per_m === 0
        ? `The line's own friction holds its horizontal load and it has no net uplift: no mattress is needed${at}${lift}.`
        : `One mattress restrains ${n(r.mattress_restraint_kn)} kN: it gives no restraint to the line, so no spacing `
          + `ratio is stated${lift}.`;
    }
    return `The line leaves ${n(r.unrestrained_line_load_n_per_m)} N/m to the mattresses; one mattress restrains `
      + `${n(r.mattress_restraint_kn)} kN, and the largest centre spacing is ${n(r.max_spacing_m)} m${at}${lift}.`;
  },
};
