'use strict';

// Refused inputs and overflow fields for wellbore_hydraulics (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

// No default exists for the mud or the flow: leaving one out is refused.
const required = ['mud_ppg', 'flow_gpm', 'pv_cp', 'yp_lbf_100ft2', 'measured_depth_ft'];

module.exports = {
  badInputs: [
    ...required.map(field => [`missing ${field}`, a => { delete a[field]; }, new RegExp(`${field}: field required`)]),
    ['pipe as wide as the hole', a => { a.pipe_od_in = a.hole_in; }, /pipe_od_in must be less than hole_in/],
    ['measured depth shorter than vertical', a => { a.measured_depth_ft = a.tvd_ft - 1; }, /measured_depth_ft must not be less than tvd_ft/],
    ['negative flow', a => { a.flow_gpm = -1; }, /flow_gpm: must be at least 0/],
    ['mud in kg/m3', a => { a.mud_ppg = 1200; }, /mud_ppg: must be at most 30/],
    ['hole in mm', a => { a.hole_in = 215.9; }, /hole_in: must be at most 60/],
    ['depth above range', a => { a.tvd_ft = SENTINEL; }, /tvd_ft: must be at most 40000/],
    ['text flow', a => { a.flow_gpm = 'about 400'; }, /flow_gpm: must be a number/],
    ['unknown bore field', a => { a.pipe_id_in = 4.276; }, /unknown field/],
  ],
  overflowFields: ['measured_depth_ft', 'flow_gpm'],
};
