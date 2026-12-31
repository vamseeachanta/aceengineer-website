'use strict';

// Report entries for padeye_check (format in README.md).
module.exports = {
  labels: {
    load_n: ['Pin load on the padeye', 'P', 'N'],
    pin_mm: ['Pin diameter', 'D_pin', 'mm'],
    hole_mm: ['Pin-hole diameter', 'D_h', 'mm'],
    plates: ['Main and cheek plates', '—', '—'],
    radius_mm: ['Outer radius of the plate about the hole', 'R', 'mm'],
    bearing_stress_mpa: ['Pin bearing stress', 'f_p', 'MPa'],
    pullout_shear_area_mm2: ['Two-plane pull-out shear area', 'A_s', 'mm²'],
    net_tension_area_mm2: ['Net area across the hole', 'A_n', 'mm²'],
  },
  plot: ({ q }) => ({
    checked: i => `Pin bearing and ligament areas of a padeye under ${q(i, 'load_n')}`,
    still: 'the design area and allowable stress of the code the user works to, pin bending, contact peaks, hole ovalisation and the welds',
    limit: { none: 'No allowable stress is an input: the tool gives nominal stresses and geometric areas.' },
    sweep: { input: 'load_n', span: [0.5, 2], y: 'bearing_stress_mpa' },
  }),
  answer: (i, r, n) => `The pin bearing stress is ${n(r.bearing_stress_mpa)} MPa on ${n(r.total_thickness_mm)} mm of `
    + `plate; the two-plane pull-out area is ${n(r.pullout_shear_area_mm2)} mm² and the net area across the hole `
    + `${n(r.net_tension_area_mm2)} mm². No allowable stress is applied.`,
};
