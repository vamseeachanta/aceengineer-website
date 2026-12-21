'use strict';

// Refused inputs and overflow fields for semisub_stability (read by tests/js/mcp-server.test.js).


module.exports = {
  badInputs: [
    ['missing draft', a => { delete a.draft_m; }, /draft_m: field required/],
    ['unknown pontoon', a => { a.pontoon = 'single'; }, /pontoon: must be one of/],
    ['weight in kg', a => { a.weight_t = 23000000; }, /weight_t: must be at most 500000/],
    ['four column numbers', a => { a.columns_m = [12, 12, 60, 60]; }, /columns_m: must have at least 5 items/],
    ['zero column size', a => { a.columns_m[0] = 0; }, /columns_m, pontoon_m and draft_m must be positive/],
    ['KG below the keel', a => { a.kg_m = -1; }, /kg_m must be at least 0/],
    ['draft above the column top', a => { a.draft_m = 40; }, /draft_m must lie between the pontoon height and the column top/],
    ['columns wider than the pontoon', a => { a.columns_m[1] = 14; }, /columns_m width must not exceed pontoon_m width/],
    ['overlapping ring pontoons', a => { a.columns_m = [10, 12, 11.5, 60, 36]; }, /cross pontoons would overlap/],
    ['compartment outside the hull', a => { a.compartments[0].box_m = [-1, 1, -5, 5, 0, 8]; }, /compartments\.0\.box_m does not fit the hull/],
    ['tank range reversed', a => { a.tanks[0].box_m = [-35, -19, 24.5, 35.5, 7.5, 0.5]; }, /tanks\.0\.box_m must give x0 < x1, y0 < y1 and z0 < z1/],
    ['permeability on a tank', a => { a.tanks[0].permeability = 0.9; }, /tanks\.0\.permeability: permeability is a field of a compartment/],
    ['permeability above one', a => { a.compartments[0].permeability = 1.5; }, /permeability: must be at most 1/],
  ],
  overflowFields: ['draft_m', 'weight_t', 'kg_m'],
};
