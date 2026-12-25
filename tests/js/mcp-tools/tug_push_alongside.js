'use strict';

// Refused inputs and overflow fields for tug_push_alongside (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['no wind coefficient: none defaults', a => { delete a.wind_cy; }, /wind_cy: field required/],
    ['no push fraction', a => { delete a.push_fraction; }, /push_fraction: field required/],
    ['a push fraction as a percentage', a => { a.push_fraction = 80; }, /push_fraction: must be at most 1/],
    ['zero bollard pull', a => { a.bollard_pull_tf = 0; }, /bollard_pull_tf: must be greater than 0/],
    ['bollard pull in kN', a => { a.bollard_pull_tf = SENTINEL; }, /bollard_pull_tf: must be at most 300/],
    ['a negative current speed', a => { a.current_speed_m_s = -0.5; }, /current_speed_m_s: must be at least 0/],
    ['wind speed in km/h far above range', a => { a.wind_speed_m_s = 200; }, /wind_speed_m_s: must be at most 80/],
    ['a fractional tug count', a => { a.tugs_fwd = 1.5; }, /tugs_fwd: must be a whole number/],
    ['the forward tug aft of the aft tug', a => { a.tug_fwd_m = -80; }, /forward tug must lie forward of the aft tug/],
    ['length as text', a => { a.ship_length_m = '200'; }, /ship_length_m: must be a number/],
    ['a field the engine does not take', a => { a.wave_height_m = 1; }, /unknown field/],
  ],
  overflowFields: ['ship_length_m', 'wind_area_m2'],
  // No code clause is applied: drag-form statics with caller coefficients.
  uncited: true,
};
