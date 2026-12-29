'use strict';

// Refused inputs for ballast_list_trim (read by tests/js/mcp-server.test.js).
module.exports = {
  badInputs: [
    ['missing hydrostatics', a => { delete a.hydrostatics; }, /hydrostatics: field required/],
    ['missing MCT', a => { delete a.hydrostatics.mct_t_m_per_m; }, /mct_t_m_per_m: field required/],
    ['zero displacement', a => { a.hydrostatics.displacement_t = 0; }, /displacement_t: must be greater than 0/],
    ['LCF beyond the length', a => { a.hydrostatics.lcf_m = 120; }, /lcf_m must lie between 0 and lbp_m/],
    ['no tanks', a => { a.tanks = []; }, /tanks/],
    ['a tank without a centroid', a => { delete a.tanks[0].cz_m; }, /cz_m: field required/],
    ['a tank density above 30 t/m3', a => { a.tanks[0].density_t_m3 = 31; }, /tanks\[0\]\.density_t_m3: must be at most 30/],
    ['negative free-surface inertia', a => { a.tanks[0].i_t_m4 = -1; }, /i_t_m4: must be at least 0/],
    ['a fill fraction above 1', a => { a.fill_fractions = [1.2]; }, /fill_fractions/],
    ['an engine table the tool does not take', a => { a.hydrostatic_table = []; }, /unknown field/],
  ],
  overflowFields: [],
  // No code clause is applied: the small-weight method, named in references.
  uncited: true,
};
