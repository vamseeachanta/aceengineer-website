'use strict';

// Property spec for liquid_cooling_loop_screen; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented one-branch water loops: 20 to 150 kW, supply 20 to 40 degC, rise 5 to 12 K, 5 to 20 m of 25 mm tube.
  cases: r => ({
    it_load_kw: uniform(r, 20, 150), supply_temp_c: uniform(r, 20, 40), target_dt_c: uniform(r, 5, 12),
    branches: [{ segments: [{ length_m: uniform(r, 5, 20), diameter_m: 0.025, roughness_m: 1.5e-6 }], k_factor: uniform(r, 1, 8) }],
  }),
  // More heat needs more flow and a larger pressure drop; a larger rise needs less flow.
  dirs: {
    it_load_kw: ['+mass_flow_kg_s', '+total_flow_lpm', '+loop_pressure_drop_kpa'],
    target_dt_c: ['-total_flow_lpm', '+return_temp_c'],
  },
  // The flow is proportional to the heat load; the coolant properties do not change with it.
  scale: [
    { by: { it_load_kw: 1.2 }, expect: { mass_flow_kg_s: 1.2, total_flow_lpm: 1.2, density_kg_m3: 1 } },
  ],
};
