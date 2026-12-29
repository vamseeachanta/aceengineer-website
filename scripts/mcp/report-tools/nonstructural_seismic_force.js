'use strict';

// Report entries for nonstructural_seismic_force (format in README.md).
module.exports = {
  labels: {
    wp_kn: ['Component operating weight', 'W_p', 'kN'],
    sds: ['Design short-period spectral acceleration', 'S_DS', 'g'],
    ap: ['Component amplification factor', 'a_p', '—'],
    rp: ['Component response modification factor', 'R_p', '—'],
    ip: ['Component importance factor', 'I_p', '—'],
    z_m: ['Attachment height above the base', 'z', 'm'],
    h_m: ['Average roof height above the base', 'h', 'm'],
    fp_kn: ['Seismic design force', 'F_p', 'kN'],
    fp_equation_kn: ['Force from Eq. 13.3-1', 'F_p,13.3-1', 'kN'],
    fp_min_kn: ['Lower bound, Eq. 13.3-3', 'F_p,min', 'kN'],
    fp_max_kn: ['Upper bound, Eq. 13.3-2', 'F_p,max', 'kN'],
    z_over_h: ['Height ratio used', 'z/h', '—'],
    fv_kn: ['Concurrent vertical force magnitude', 'F_v', 'kN'],
  },
  plot: ({ q }) => ({
    checked: i => `Seismic design force on a ${q(i, 'wp_kn')} nonstructural component`,
    still: 'ap and Rp for the component type (ASCE 7-16 Chapter 13), the anchorage (13.4) and the component capacity',
    limit: { none: 'No capacity is an input: the tool gives the force, it does not check the component or its anchors.' },
    sweep: { input: 'z_m', span: [0.2, 1.8], y: 'fp_kn' },
  }),
  primary: 'fp_kn',
};
