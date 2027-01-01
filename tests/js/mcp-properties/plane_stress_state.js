'use strict';

// Property spec for plane_stress_state; the format is in _helpers.js.
const { uniform, notBelow, notAbove, close } = require('./_helpers');

module.exports = {
  // Invented plane stress states of -400 to 400 MPa, any turn, with a 100 to 500 MPa allowable.
  cases: r => ({
    sigma_x_mpa: uniform(r, -400, 400),
    sigma_y_mpa: uniform(r, -400, 400),
    tau_xy_mpa: uniform(r, -200, 200),
    element_angle_deg: uniform(r, -180, 180),
    allowable_mpa: uniform(r, 100, 500),
  }),
  // A larger allowable lowers both utilisations (the stresses are signed, so no direction is set on them).
  dirs: {
    allowable_mpa: ['-von_mises_utilisation', '-tresca_utilisation'],
  },
  // Linear in the stresses: every stress scales with them, the principal direction does not change.
  scale: [
    { by: { sigma_x_mpa: 2, sigma_y_mpa: 2, tau_xy_mpa: 2 },
      expect: { sigma_1_mpa: 2, sigma_2_mpa: 2, von_mises_mpa: 2, tresca_mpa: 2, mohr_radius_mpa: 2, principal_angle_deg: 1 } },
  ],
  paths: [
    // The sum of the normal stresses is the same on every element (first invariant).
    args => ({ args, check: (a, b) => close(b.sigma_x_turned_mpa + b.sigma_y_turned_mpa, b.sigma_x_mpa + b.sigma_y_mpa, 1e-9)
      || Math.abs(b.sigma_x_turned_mpa + b.sigma_y_turned_mpa - b.sigma_x_mpa - b.sigma_y_mpa) < 1e-9 }),
    // Von Mises lies between sqrt(3)/2 and 1 times Tresca for any stress state.
    args => ({ args, check: (a, b) => notAbove(b.von_mises_mpa, b.tresca_mpa)
      && notBelow(b.von_mises_mpa, (Math.sqrt(3) / 2) * b.tresca_mpa) }),
    // Turning the element by 90 degrees swaps the two normal stresses.
    args => ({
      args: { ...args, element_angle_deg: args.element_angle_deg + 90 },
      check: (a, b) => Math.abs(b.sigma_x_turned_mpa - a.sigma_y_turned_mpa) < 1e-9 * Math.max(1, Math.abs(a.sigma_y_turned_mpa)),
    }),
  ],
};
