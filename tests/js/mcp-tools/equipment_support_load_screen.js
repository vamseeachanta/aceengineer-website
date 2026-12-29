'use strict';

// Refused inputs and overflow fields for equipment_support_load_screen (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['footprint longer than the span', a => { a.footprint_length_m = 5; }, /footprint_length_m: must not exceed span_m/],
    ['wind speed without Kz, Kd, Cf and Af', a => { a.wind_speed_ms = 40; }, /kz, kd, cf, projected_area_m2: field required/],
    ['Ip not 1.0 or 1.5', a => { a.importance_factor = 1.25; }, /importance_factor: must be one of/],
    ['zero beam spacing', a => { a.beam_spacing_m = 0; }, /beam_spacing_m: must be greater than 0/],
    ['missing SDS', a => { delete a.sds; }, /sds: field required/],
  ],
  overflowFields: ['equipment_weight_kn', 'span_m'],
};
