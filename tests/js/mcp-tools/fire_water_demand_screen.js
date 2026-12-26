'use strict';

// Refused inputs and overflow fields for fire_water_demand_screen (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['an unknown hazard class', a => { a.hazard_class = 'office'; }, /hazard_class: must be one of/],
    ['a design area below the curve', a => { a.design_area_ft2 = 1000; }, /outside the ordinary_1 curve/],
    ['an overage below 1', a => { a.overage_factor = 0.9; }, /overage_factor: must be at least 1/],
    ['a sprinkler K without its coverage', a => { a.sprinkler_k = 5.6; }, /give sprinkler_k and sprinkler_coverage_ft2 together/],
    ['a feed path without a sprinkler', a => { a.path_length_ft = 100; a.path_diameter_in = 2; a.path_c_factor = 120; },
      /needs sprinkler_k and sprinkler_coverage_ft2/],
    ['the building height is not an input', a => { a.building_height_ft = 40; }, /unknown field/],
  ],
  overflowFields: ['design_area_ft2', 'overage_factor', 'sprinkler_flow_gpm'],
};
