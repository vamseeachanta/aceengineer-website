'use strict';

// Property spec for fire_water_demand; the format is in _helpers.js.
const { logUniform } = require('./_helpers');

const BASIS = { standard: 'user basis', edition: 'project', clause: 'rate table' };

module.exports = {
  // Invented fire areas: one zone of 20 m2 to 2,000 m2 at 4 to 30 L/min/m2, into a 0.3 m two-path ring main.
  cases: r => ({
    deluge_zones: [{ area_m2: logUniform(r, 20, 2000), application_rate_lpm_m2: logUniform(r, 4, 30) }],
    rate_basis: BASIS,
    ring_main: {
      inner_diameter_m: 0.3, roughness_m: 0.000045, density_kg_m3: 1025, kinematic_viscosity_m2_s: 0.00000119,
      path_a_length_m: logUniform(r, 50, 500), path_b_length_m: logUniform(r, 50, 500), elevation_change_m: 15,
    },
    remote_pressure_required_kpa: logUniform(r, 300, 1500),
  }),
  dirs: {
    remote_pressure_required_kpa: ['+pump_discharge_pressure_kpa', '+pump_head_m'],
  },
  scale: [],
};
