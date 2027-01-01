'use strict';

// Refused inputs and overflow fields for wind_assist_thrust_and_heel (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['settings not increasing', a => { a.table = [{ setting: 2, cl: 1, cd: 0.1 }, { setting: 1, cl: 1, cd: 0.1 }]; },
      /table settings must be strictly increasing/],
    ['one table row', a => { a.table = [{ setting: 1, cl: 1, cd: 0.1 }]; }, /table/],
    ['a row without cd', a => { a.table = [{ setting: 1, cl: 1 }, { setting: 2, cl: 1, cd: 0.1 }]; }, /cd/],
    ['a blank table source', a => { a.table_source = ' '; }, /table_source must name the document/],
    ['a rig type the engine does not take', a => { a.rig_type = 'square_rig'; }, /rig_type/],
    ['a wind reference the engine does not take', a => { a.wind_reference = 'gust'; }, /wind_reference/],
    ['gm_m without displacement_t', a => { a.gm_m = 1; }, /displacement_t and gm_m are given together/],
    ['true_10m without z_ref_m', a => { a.wind_reference = 'true_10m'; }, /z_ref_m is required/],
    ['a negative wind speed', a => { a.wind_speed_mps = -1; }, /wind_speed_mps/],
    ['a field the engine does not take', a => { a.gust_factor = 1.2; }, /unknown field/],
  ],
  overflowFields: ['area_m2', 'wind_speed_mps'],
  // The Circ.896 clauses are marked "to verify" in digitalmodel, and the CL/CD table is the user's.
  uncited: true,
};
