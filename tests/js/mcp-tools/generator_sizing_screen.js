'use strict';

// Refused inputs and overflow fields for generator_sizing_screen (read by tests/js/mcp-server.test.js).

module.exports = {
  // The method cites ISO 8528-1 and IEEE 3002.7 by title only, editions not checked: no clause to cite.
  uncited: true,
  badInputs: [
    ['an all-zero load profile', a => { a.load_profile_kw = [0, 0]; }, /load_profile_kw: must have a positive peak/],
    ['an empty load profile', a => { a.load_profile_kw = []; }, /load_profile_kw/],
    ['a negative load value', a => { a.load_profile_kw = [1800, -1]; }, /must be at least 0/],
    ['a zero power factor', a => { a.power_factor = 0; }, /power_factor: must be greater than 0/],
    ['a power factor above 1', a => { a.power_factor = 80; }, /power_factor: must be at most 1/],
    ['an n+3 scheme', a => { a.redundancy = 'n+3'; }, /redundancy/],
    ['a zero unit rating', a => { a.unit_rating_kw = 0; }, /unit_rating_kw: must be greater than 0/],
    ['a zero nameplate kVA', a => { a.unit_rating_kva = 0; }, /unit_rating_kva: must be greater than 0/],
    ['a nameplate kVA below the kW rating', a => { a.unit_rating_kva = 999; },
      /unit_rating_kva: must be at least unit_rating_kw/],
    ['a true nameplate kVA', a => { a.unit_rating_kva = true; }, /unit_rating_kva: must be a number/],
    ['a temperature rate without its threshold', a => { delete a.derate_above_temp_c; },
      /give both the temperature derating rate and its threshold/],
    ['an altitude rate that leaves no capacity', a => { a.altitude_derate_pct_per_100m = 100; },
      /altitude derating leaves no capacity at this site/],
    ['an ambient above 60 C', a => { a.ambient_temp_c = 61; }, /ambient_temp_c: must be at most 60/],
  ],
  overflowFields: ['step_load_kw', 'altitude_m'],
};
