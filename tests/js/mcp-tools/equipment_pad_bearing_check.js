'use strict';

// Refused inputs, overflow fields and limit cases for equipment_pad_bearing_check (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['no allowable and no soil class', a => { delete a.soil_class; }, /soil_allowable_bearing_kpa or soil_class: give at least one/],
    ['seismic without SDS', a => { delete a.sds; }, /sds: field required when lateral_load is 'seismic'/],
    ['soil class 6', a => { a.soil_class = 6; }, /soil_class: must be one of/],
    ['zero pad width', a => { a.pad_width_m = 0; }, /pad_width_m: must be greater than 0/],
    ['negative lateral force', a => { a.lateral_force_kn = -1; }, /lateral_force_kn: must be at least 0/],
    ['an unknown lateral load', a => { a.lateral_load = 'snow'; }, /lateral_load: must be one of/],
  ],
  overflowFields: ['equipment_weight_kn', 'pad_length_m'],
  limitCases: [
    // The allowable set at the example's peak bearing pressure divided by s: s above 1 fails bearing only.
    ['bearing allowable', (s, tool) => ({ ...tool.example,
      soil_allowable_bearing_kpa: tool.compute(tool.example).result.bearing_q_max_kpa / s }), 'within_limits', true, false],
  ],
  unitSlips: [
    [{ soil_allowable_bearing_kpa: 2000 }, 'soil_allowable_bearing_kpa', 'within_limits', '2000 psf entered as kPa'],
  ],
};
