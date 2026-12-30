'use strict';

// Property spec for mooring_catenary; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  cases: r => {
    const height = uniform(r, 20, 500);
    return { horizontal_tension_kn: logUniform(r, 50, 3000), height_m: height, length_m: height * uniform(r, 3, 10), submerged_weight_kg_per_m: logUniform(r, 20, 400) };
  },
  dirs: {
    horizontal_tension_kn: ['+fairlead_tension_kn', '+horizontal_distance_m'],
    height_m: ['+fairlead_tension_kn'],
    submerged_weight_kg_per_m: ['+fairlead_tension_kn', '-horizontal_distance_m'],
    length_m: ['+grounded_length_m'],
  },
  scale: [{ by: { horizontal_tension_kn: 2, submerged_weight_kg_per_m: 2 }, expect: { fairlead_tension_kn: 2, arc_length_m: 1, horizontal_distance_m: 1 } }],
};
