'use strict';

// Property spec for line_sizing; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented water lines: 0.001 to 0.2 m3/s, limits 1.5 to 4 m/s, 10 to 1,000 m.
  cases: r => ({
    phase: 'liquid', flow_m3_s: uniform(r, 0.001, 0.2), density_kg_m3: uniform(r, 990, 1030),
    viscosity_pa_s: uniform(r, 0.0008, 0.0015), length_m: uniform(r, 10, 1000), roughness_m: 0.000045,
    velocity_limit_m_s: uniform(r, 1.5, 4),
  }),
  // The chosen size never shrinks when the flow grows, nor grows when the velocity limit is raised.
  dirs: {
    flow_m3_s: ['+nps'],
    velocity_limit_m_s: ['-nps'],
  },
};
