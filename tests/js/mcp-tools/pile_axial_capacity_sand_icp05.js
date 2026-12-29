'use strict';

// Refused inputs and overflow fields for pile_axial_capacity_sand_icp05 (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['missing qc profile', a => { delete a.qc_kpa; }, /qc_kpa: field required/],
    ['unpaired qc point', a => { a.qc_kpa = a.qc_kpa.slice(1); }, /one value per depth/],
    ['first depth below the mudline', a => { a.depth_m = a.depth_m.map(z => z + 1); }, /must start at 0/],
    ['depth not increasing', a => { a.depth_m[3] = a.depth_m[2]; }, /strictly increase/],
    ['negative qc', a => { a.qc_kpa[2] = -1; }, /must be at least 0/],
    ['inner diameter equal to the outer', a => { a.inner_diameter_m = a.outer_diameter_m; }, /inner_diameter_m must be below/],
    ['diameter above 3 m', a => { a.outer_diameter_m = 3.5; }, /outer_diameter_m: must be at most 3/],
    ['Dr above 1', a => { a.inner_diameter_m = 0.95; a.relative_density = 1.1; }, /relative_density: must be at most 1/],
    ['open-ended without Dr', a => { a.inner_diameter_m = 0.95; }, /relative_density is required/],
    ['delta_f at 90 deg', a => { a.delta_f_deg = 90; }, /delta_f_deg: must be less than 90/],
    ['CPT too short', a => { a.penetration_m = 21; }, /CPT ends at/],
  ],
  overflowFields: ['penetration_m'],
};
