'use strict';

// Property spec for pipe_corrosion_b31g; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  // Invented pipes: D 100 to 1200 mm, D/t 15 to 100, defects 0 to 79 % deep and 5 to 2000 mm long.
  cases: r => {
    const od_mm = uniform(r, 100, 1200);
    return {
      od_mm,
      wall_mm: od_mm / uniform(r, 15, 100),
      depth_pct_wall: uniform(r, 0, 79),
      length_mm: logUniform(r, 5, 2000),
      smys_mpa: uniform(r, 200, 560),
      maop_mpa: uniform(r, 1, 20),
      safety_factor: uniform(r, 1.39, 2),
    };
  },
  dirs: {
    // A deeper or longer defect never raises the failure pressure; a stronger pipe never lowers it.
    depth_pct_wall: ['-failure_pressure_mpa', '-safe_pressure_mpa'],
    length_mm: ['-failure_pressure_mpa', '-safe_pressure_mpa'],
    smys_mpa: ['+failure_pressure_mpa', '+safe_pressure_mpa'],
    safety_factor: ['-safe_pressure_mpa'],
  },
  scale: [{ by: { smys_mpa: 2 }, expect: { failure_pressure_mpa: 2, safe_pressure_mpa: 2 } }],
};
