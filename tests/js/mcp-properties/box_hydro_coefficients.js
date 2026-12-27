'use strict';

// Property spec for box_hydro_coefficients; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented flat boxes (mudmats, frames) whose face ratios stay inside tables T1 to T3.
  cases: r => {
    const length = uniform(r, 3, 12);
    const width = length * uniform(r, 0.5, 1);
    const height = uniform(r, 0.3, 0.2 * width);
    const air = Math.min(uniform(r, 5, 60), 3 * length * width * height);
    return {
      weight_air_te: air,
      weight_water_te: air * uniform(r, 0.8, 0.9),
      length_m: length,
      width_m: width,
      height_m: height,
      perforation_pct: uniform(r, 0, 50),
      xg_m: uniform(r, -0.5, 0.5),
      yg_m: uniform(r, -0.5, 0.5),
      zg_m: uniform(r, -height / 2, height / 2),
    };
  },
  // More perforation never raises the z drag area or the z added mass; more mass in air never lowers the bottom-face inertia.
  dirs: {
    perforation_pct: ['-ad_z_m2', '-added_mass_z_te'],
    weight_air_te: ['+i_bottom_x_te_m2', '+i_bottom_y_te_m2', '+i_bottom_z_te_m2'],
  },
};
