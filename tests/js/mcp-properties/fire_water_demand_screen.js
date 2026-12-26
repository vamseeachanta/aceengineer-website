'use strict';

// Property spec for fire_water_demand_screen; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented Ordinary Hazard Group 1 halls on the NFPA 13 curve (1,500 to 3,400 ft2, so 1.15 times the area stays on it).
  cases: r => ({ hazard_class: 'ordinary_1', design_area_ft2: uniform(r, 1500, 3400), overage_factor: uniform(r, 1, 1.6) }),
  // More overage gives more flow and a larger tank. On the OH1 curve, density x area rises with area up to 4,500 ft2.
  dirs: {
    overage_factor: ['+sprinkler_flow_gpm', '+total_flow_gpm', '+tank_volume_gal'],
    design_area_ft2: ['+sprinkler_flow_gpm', '-density_gpm_ft2', '+tank_volume_gal'],
  },
  // The sprinkler flow is proportional to the overage; the curve density and the hose allowance do not change.
  scale: [
    { by: { overage_factor: 1.2 }, expect: { sprinkler_flow_gpm: 1.2, density_gpm_ft2: 1, hose_allowance_gpm: 1 } },
  ],
};
