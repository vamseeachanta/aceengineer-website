'use strict';

// Property spec for hole_stress_concentration; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented elliptical holes under remote tension normal to the a-axis, in wide plates.
  cases: r => ({
    shape: 'ellipse',
    semi_axis_a_mm: uniform(r, 1, 50),
    semi_axis_b_mm: uniform(r, 1, 50),
    load_angle_deg: 90,
    remote_stress_mpa: uniform(r, 10, 400),
  }),
  // Kt = 1 + 2a/b for load normal to the a-axis: a longer a raises it, a longer b lowers it.
  dirs: {
    semi_axis_a_mm: ['+kt', '+peak_stress_mpa'],
    semi_axis_b_mm: ['-kt', '-peak_stress_mpa'],
    remote_stress_mpa: ['+peak_stress_mpa'],
  },
  // Linear elasticity: the peak stress scales with the remote stress, Kt does not depend on it or on the hole size.
  scale: [
    { by: { remote_stress_mpa: 2 }, expect: { peak_stress_mpa: 2, kt: 1 } },
    { by: { semi_axis_a_mm: 3, semi_axis_b_mm: 3 }, expect: { kt: 1, peak_stress_mpa: 1, peak_point_x_mm: 3 } },
  ],
};
