'use strict';

// Report entries for plane_stress_state (format in README.md).
module.exports = {
  labels: {
    sigma_x_mpa: ['Normal stress on x faces', 'σx', 'MPa'],
    sigma_y_mpa: ['Normal stress on y faces', 'σy', 'MPa'],
    tau_xy_mpa: ['In-plane shear stress', 'τxy', 'MPa'],
    element_angle_deg: ['Turn of the element from x, counter-clockwise', 'θ', 'deg'],
    allowable_mpa: ['Allowable stress (caller)', 'σ_allow', 'MPa'],
    sigma_x_turned_mpa: ['Normal stress on the turned x face', "σx'", 'MPa'],
    sigma_y_turned_mpa: ['Normal stress on the turned y face', "σy'", 'MPa'],
    tau_turned_mpa: ['Shear stress on the turned element', "τx'y'", 'MPa'],
    mohr_centre_mpa: ["Mohr's circle centre", 'c', 'MPa'],
    mohr_radius_mpa: ["Mohr's circle radius", 'R', 'MPa'],
    sigma_1_mpa: ['Major principal stress', 'σ1', 'MPa'],
    sigma_2_mpa: ['Minor in-plane principal stress', 'σ2', 'MPa'],
    principal_angle_deg: ['Angle of the σ1 plane from x', 'θp', 'deg'],
    max_in_plane_shear_mpa: ['Largest in-plane shear stress', 'τmax,in-plane', 'MPa'],
    max_shear_overall_mpa: ['Largest shear stress overall', 'τmax', 'MPa'],
    von_mises_mpa: ['Von Mises equivalent stress', 'σvM', 'MPa'],
    tresca_mpa: ['Tresca equivalent stress', 'σTr', 'MPa'],
    von_mises_utilisation: ['Von Mises utilisation', 'σvM / σ_allow', '—'],
    tresca_utilisation: ['Tresca utilisation', 'σTr / σ_allow', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Plane stress state with σx ${q(i, 'sigma_x_mpa')}, σy ${q(i, 'sigma_y_mpa')} and τxy ${q(i, 'tau_xy_mpa')}`,
    still: 'the through-thickness stress of a thick wall, the code allowable and its safety factor',
    limit: { none: 'No code allowable is held: utilisation is the ratio to the allowable the caller gives, not a pass or fail.' },
    sweep: { input: 'tau_xy_mpa', span: [0.5, 1.5], y: 'von_mises_mpa' },
  }),
  answer: (i, r, n) => `The principal stresses are ${n(r.sigma_1_mpa)} MPa and ${n(r.sigma_2_mpa)} MPa, with σ1 at `
    + `${n(r.principal_angle_deg)} deg from x; the largest shear overall is ${n(r.max_shear_overall_mpa)} MPa and the von Mises `
    + `stress ${n(r.von_mises_mpa)} MPa`
    + (r.von_mises_utilisation === null ? '.' : `, ratio ${n(r.von_mises_utilisation)} to the allowable of ${n(i.allowable_mpa)} MPa.`),
};
