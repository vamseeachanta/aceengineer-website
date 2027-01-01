'use strict';

const displaced = 1025 * 9.80665 * Math.PI * 0.5 ** 2 / 4;
const sand = { name: 'sand', material: 'sand', thickness_m: 0.8, submerged_unit_weight_n_per_m3: 8041.453 };

// Refused inputs and overflow fields for buried_pipe_cover_screen (read by tests/js/mcp-server.test.js).
module.exports = {
  badInputs: [
    ['no trench depth: an input, never assumed', a => { delete a.trench_depth_m; }, /trench_depth_m: field required/],
    ['a zero pipe diameter', a => { a.pipe_outer_diameter_m = 0; }, /pipe_outer_diameter_m: must be above 0/],
    ['a zero layer thickness', a => { a.layers[0].thickness_m = 0; }, /layers\.0\.thickness_m: must be above 0/],
    ['a layer of an unlisted material', a => { a.layers[0].material = 'peat'; }, /layers\.0\.material: must be one of/],
    ['an empty layer list', a => { a.layers = []; }, /layers: must hold 1 to 8 layers/],
    ['a reserved layer name', a => { a.layers[0].name = 'pipe'; }, /layers\.0\.name: 'pipe' is repeated or reserved/],
    ['the cover stack below the crown', a => { a.layers = [{ ...a.layers[0], thickness_m: 0.3 }]; }, /pipe not covered/],
    ['a stack above the seabed without a berm', a => { a.trench_depth_m = 1.5; }, /a berm is not offered/],
    ['a negative demand', a => { a.required_download_n_per_m = -1; }, /required_download_n_per_m: must be at least 0/],
    ['a sea water density is not offered', a => { a.seawater_density_kg_per_m3 = 1030; }, /unknown field/],
    ['a diameter as text', a => { a.pipe_outer_diameter_m = 'about 0.5'; }, /pipe_outer_diameter_m: must be a number/],
    ['a berm is not offered', a => { a.berm_crest_width_m = 1; }, /unknown field/],
    ['an uplift factor is not offered', a => { a.uplift_factor = 0.5; }, /unknown field/],
  ],
  overflowFields: ['pipe_outer_diameter_m', 'trench_depth_m'],
  limitCases: [
    ['flotation in water', (s, t) => ({ ...t.example, pipe_submerged_weight_n_per_m: (1.1 / s - 1) * displaced,
      pipe_specific_gravity: 1.1 / s }),
      'vertical_stability_in_water.status', 'pass', 'fail'],
    ['soil minimum', (s, t) => ({ ...t.example, layers: [sand], pipe_submerged_weight_n_per_m: (1.8 / s - 1) * displaced,
      pipe_specific_gravity: 1.8 / s }),
      'liquefied_backfill.f109_status', 'pass', 'fail'],
    ['specified flotation', (s, t) => ({ ...t.example, layers: [sand], pipe_submerged_weight_n_per_m: (1.98 - 1) * displaced,
      pipe_specific_gravity: 1.98, flotation_safety_factor: 1.1 * s }),
      'liquefied_backfill.status', 'pass', 'fail'],
    // At equality the pipe is not lighter. Below the minimum only sinking passes.
    ['sinking', (s, t) => ({ ...t.example, layers: [sand], pipe_submerged_weight_n_per_m: (1.8 / s - 1) * displaced,
      pipe_specific_gravity: 1.8 / s }),
      'sinking.status', 'not established', 'pass'],
    ['download', (s, t) => ({ ...t.example, required_download_n_per_m: 9459.827066177872 * s }),
      'download.status', 'pass', 'fail'],
  ],
  unitSlips: [
    [{ layers: [{ ...sand, submerged_unit_weight_n_per_m3: 9 }] },
      'submerged_unit_weight_n_per_m3', 'liquefied_backfill.status', 'kN/m3 entered as N/m3'],
  ],
};
