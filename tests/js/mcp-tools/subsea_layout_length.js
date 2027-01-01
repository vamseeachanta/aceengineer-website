'use strict';

// Refused inputs and overflow fields for subsea_layout_length (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing wells', a => { delete a.wells; }, /wells: field required/],
    ['no wells', a => { a.wells = []; }, /wells: must have at least 1 items/],
    ['duplicate id', a => { a.wells[1].id = a.wells[0].id; }, /wells: duplicate well id/],
    ['blank id', a => { a.wells[0].id = '  '; }, /wells: each id must contain text/],
    ['zero manifolds', a => { a.n_manifolds = 0; }, /n_manifolds: must be at least 1/],
    ['coordinate beyond the plane bound', a => { a.wells[0].x_km = SENTINEL * 100; }, /wells\.0\.x_km: must be at most 1000000/],
  ],
  overflowFields: [],
  // A geometric median and straight-line lengths are definitions with no code clause to cite.
  uncited: true,
};
