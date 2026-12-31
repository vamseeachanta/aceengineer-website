'use strict';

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
};
