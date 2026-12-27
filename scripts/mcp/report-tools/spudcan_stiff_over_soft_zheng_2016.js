'use strict';

// Report entries for spudcan_stiff_over_soft_zheng_2016 (format in README.md).
module.exports = {
  labels: {
    q_u0_kpa: ['Lower bound with the base at the stiff-clay surface', 'q_u0', 'kPa'],
    q_peak_kpa: ['Peak bearing pressure', 'q_peak', 'kPa'],
    q_peak_fit_kpa: ['Fitted peak bearing pressure', 'q_peak,fit', 'kPa'],
    q_peak_over_su_soft: ['Peak bearing factor on the soft clay', 'q_peak/s_ub', '—'],
    d_peak_m: ['Depth of the peak', 'd_peak', 'm'],
    d_peak_over_d: ['Peak depth over diameter', 'd_peak/D', '—'],
    peak_in_crust: ['Peak inside the stiff layer', '—', '—'],
    peak_force_kn: ['Peak load', 'V_peak', 'kN'],
    su_ratio: ['Strength ratio', 's_ub/s_ut', '—'],
    thickness_ratio: ['Thickness ratio', 't/D', '—'],
    gradient_ratio: ['Gradient ratio', 'kD/s_ub', '—'],
    in_calibration_range: ['Inside the calibration range', '—', '—'],
    lower_bound_status: ['Lower bound q_u0', '—', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Zheng et al. (2016) peak of a ${q(i, 'diameter_m')} spudcan on a ${q(i, 'crust_thickness_m')} stiff clay layer over soft clay`,
    still: 'the net or gross basis of q_peak, the soil profile against the site investigation, the ISO 19905-1 and SNAME methods, and the factored checks',
    limit: { none: 'No limit is an input: the tool returns the fitted peak, not a check against a preload.' },
    sweep: { input: 'crust_thickness_m', span: [0.8, 1.2], y: 'q_peak_kpa' },
  }),
  answer: (i, r, n) => `The fitted peak bearing pressure is ${n(r.q_peak_kpa)} kPa (${n(r.peak_force_kn)} kN) at ${n(r.d_peak_m)} m; `
    + `the inputs are ${r.in_calibration_range ? 'inside' : 'outside'} the calibration range.`,
};
