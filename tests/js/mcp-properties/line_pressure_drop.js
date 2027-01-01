'use strict';

// Property spec for line_pressure_drop; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  cases: r => ({
    flow_m3_h: logUniform(r, 1, 5000), inner_diameter_m: logUniform(r, 0.02, 1.5), length_m: logUniform(r, 1, 5000),
    roughness_m: logUniform(r, 1e-6, 1e-3), density_kg_m3: uniform(r, 700, 1100),
    kinematic_viscosity_m2_s: logUniform(r, 5e-7, 1e-4), minor_loss_k: uniform(r, 0, 20), elevation_change_m: uniform(r, 0, 20),
  }),
  dirs: {
    flow_m3_h: ['+velocity_m_s', '+reynolds', '+head_loss_m', '+pressure_drop_kpa'],
    length_m: ['+friction_head_m', '+head_loss_m'],
    roughness_m: ['+friction_factor', '+head_loss_m'],
    minor_loss_k: ['+minor_head_m', '+head_loss_m'],
    elevation_change_m: ['+total_head_m'],
  },
  scale: [
    { by: { density_kg_m3: 2 }, expect: { pressure_drop_kpa: 2 } },
    { by: { length_m: 2, minor_loss_k: 2 }, expect: { head_loss_m: 2 } },
  ],
};
