'use strict';

// Refused inputs and overflow fields for tug_push_alongside (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['no wind coefficient: none defaults', a => { delete a.wind_cy; }, /wind_cy: field required/],
    ['no push fraction', a => { delete a.push_frac; }, /push_frac: field required/],
    ['a push fraction as a percentage', a => { a.push_frac = 80; }, /push_frac: must be at most 1/],
    ['zero bollard pull', a => { a.bollard_tf = 0; }, /bollard_tf: must be greater than 0/],
    ['a negative bollard pull', a => { a.bollard_tf = -50; }, /bollard_tf: must be greater than 0/],
    ['a negative current speed', a => { a.cur_m_s = -0.5; }, /cur_m_s: must be at least 0/],
    ['wind speed in km/h far above range', a => { a.wind_m_s = 200; }, /wind_m_s: must be at most 80/],
    ['a fractional tug count', a => { a.n_fwd = 1.5; }, /n_fwd: must be a whole number/],
    ['the forward tug aft of the aft tug', a => { a.fwd_m = -80; }, /forward tug must lie forward of the aft tug/],
    ['the forward tug off the ship', a => { a.fwd_m = 101; }, /both tugs must lie on the ship/],
    ['the aft tug off the ship', a => { a.aft_m = 101; }, /both tugs must lie on the ship/],
    ['a negative lateral force coefficient', a => { a.cur_cy = -0.6; }, /cur_cy: must be at least 0/],
    ['a tug count of true', a => { a.n_aft = true; }, /n_aft: must be a whole number/],
    ['a null tug count', a => { a.n_fwd = null; }, /n_fwd: must not be null/],
    ['length as text', a => { a.length_m = 'about 200'; }, /length_m: must be a number/],
    ['a field the engine does not take', a => { a.wave_height_m = 1; }, /unknown field/],
  ],
  overflowFields: ['length_m', 'wind_area_m2', 'bollard_tf'],
  // No code clause is applied: drag-form statics with caller coefficients.
  uncited: true,
};
