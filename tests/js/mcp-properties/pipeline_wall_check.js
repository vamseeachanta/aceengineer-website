'use strict';

// Property spec for pipeline_wall_check; the format is in _helpers.js. The step tools have their own specs;
// these directions are those of the workflow summary.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  cases: r => {
    const d = logUniform(r, 0.1, 1.0);
    const smys = uniform(r, 240, 560);
    return {
      outside_diameter_m: d, wall_thickness_m: d / logUniform(r, 10, 40), smys_mpa: smys, smts_mpa: smys * uniform(r, 1.1, 1.3),
      safety_class: 'normal', design_pressure_mpa: uniform(r, 1, 30), manufacturing: 'seamless', water_depth_m: uniform(r, 10, 2500),
      steel_density_kg_m3: 7850, coating_density_kg_m3: 900, coating_thickness_m: 0.003, contents_density_kg_m3: uniform(r, 0, 1000),
    };
  },
  dirs: {
    wall_thickness_m: ['-checks.0.utilisation', '-checks.1.utilisation', '-checks.2.utilisation'],
    design_pressure_mpa: ['+checks.0.utilisation', '+checks.0.required_wall_thickness_m', '+governing_required_wall_thickness_m'],
    water_depth_m: ['+checks.1.utilisation', '+checks.2.utilisation', '+checks.2.required_wall_thickness_m', '+governing_required_wall_thickness_m'],
  },
};
