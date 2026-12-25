'use strict';

// Property spec for submerged_pipe_weight; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  cases: r => {
    const d = logUniform(r, 0.1, 1.2);
    return { outside_diameter_m: d, wall_thickness_m: d / uniform(r, 8, 50), steel_density_kg_m3: uniform(r, 7700, 8000), coating_density_kg_m3: uniform(r, 600, 3800), coating_thickness_m: uniform(r, 0, 0.15), contents_density_kg_m3: uniform(r, 1.2, 1200), water_density_kg_m3: uniform(r, 1000, 1030) };
  },
  // Exception: a thicker wall at the same outside diameter replaces contents by steel, so the weight rises only
  // while the contents are lighter than steel; a thicker coating lowers the weight when the coating is lighter than water.
  dirs: {
    wall_thickness_m: ['+submerged_weight_n_per_m', '+steel_mass_kg_per_m', '-contents_mass_kg_per_m'],
    steel_density_kg_m3: ['+submerged_weight_n_per_m'],
    coating_density_kg_m3: ['+submerged_weight_n_per_m'],
    contents_density_kg_m3: ['+submerged_weight_n_per_m'],
    water_density_kg_m3: ['-submerged_weight_n_per_m'],
  },
  scale: [{
    by: { steel_density_kg_m3: 2, coating_density_kg_m3: 2, contents_density_kg_m3: 2, water_density_kg_m3: 2 },
    expect: { submerged_weight_n_per_m: 2, steel_mass_kg_per_m: 2, displaced_water_mass_kg_per_m: 2 },
  }],
};
