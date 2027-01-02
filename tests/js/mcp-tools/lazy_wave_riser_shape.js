'use strict';

// Refused inputs and overflow fields for lazy_wave_riser_shape (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing hang-off angle', a => { delete a.hangoff_angle_deg; }, /hangoff_angle_deg: field required/],
    ['vertical hang-off', a => { a.hangoff_angle_deg = 0; }, /hangoff_angle_deg: must be greater than 0/],
    ['horizontal hang-off', a => { a.hangoff_angle_deg = 90; }, /hangoff_angle_deg: must be less than 90/],
    ['bare weight above range', a => { a.bare_weight_n_m = SENTINEL; }, /bare_weight_n_m: must be at most 50000/],
    ['no net uplift over the buoyed length', a => { a.buoyed_net_uplift_n_m = 0; }, /buoyed_net_uplift_n_m: must be greater than 0/],
    ['hog bend below the sag bend', a => { a.hog_bend_above_seabed_m = 200; }, /hog_bend_above_seabed_m must exceed sag_bend_above_seabed_m/],
    ['sag bend above the hang-off', a => { a.sag_bend_above_seabed_m = 1600; a.hog_bend_above_seabed_m = 1700; }, /hangoff_to_seabed_m must exceed sag_bend_above_seabed_m/],
    ['a field the tool does not take', a => { a.hangoff_below_msl = 10; }, /unknown field/],
  ],
  overflowFields: ['hangoff_to_seabed_m', 'bare_weight_n_m'],
  // No code clause is applied: a closed-form catenary, named in references.
  uncited: true,
};
