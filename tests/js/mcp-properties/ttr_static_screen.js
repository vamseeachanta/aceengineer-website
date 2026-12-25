'use strict';

// Property spec for ttr_static_screen; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented steel TTRs, 500 to 2,500 m, with one tubing string, small offsets and moderate current.
  cases: r => {
    const od = uniform(r, 0.22, 0.36);
    return {
      length_m: uniform(r, 500, 2500),
      od_m: od,
      wt_m: od * uniform(r, 0.05, 0.09),
      inner: [{ od_m: od * 0.4, wt_m: od * 0.025 }],
      steel_kg_m3: 7850,
      e_gpa: 207,
      fluid_kg_m3: uniform(r, 600, 1100),
      sea_kg_m3: 1025,
      offset_m: uniform(r, 0, 60),
      current_n_m: uniform(r, 0, 100),
      tf_min: 1.3,
      stroke_cap_m: 7.5,
      tf: uniform(r, 1.2, 2),
    };
  },
  // Heavier contents raise the weight and, at a fixed factor, the top tension; more offset never shortens the stroke;
  // more current never lowers the shear at the wellhead.
  dirs: {
    fluid_kg_m3: ['+submerged_weight_n_per_m', '+top_tension_n'],
    offset_m: ['+geometric_stroke_m'],
    current_n_m: ['+shear_lower_n'],
    tf: ['+top_tension_n', '+base_tension_n'],
  },
  // The stroke depends on geometry only: the tension factor leaves it unchanged.
  scale: [{ by: { tf: 1.1 }, expect: { geometric_stroke_m: 1, submerged_weight_n_per_m: 1 } }],
};
