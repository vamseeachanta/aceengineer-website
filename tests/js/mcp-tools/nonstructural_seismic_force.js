'use strict';

// Refused inputs and overflow fields for nonstructural_seismic_force (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['missing SDS', a => { delete a.sds; }, /sds: field required/],
    ['Ip not 1.0 or 1.5', a => { a.ip = 1.25; }, /ip: must be one of/],
    ['ap above 2.5', a => { a.ap = 3; }, /ap: must be at most 2.5/],
    ['zero Rp', a => { a.rp = 0; }, /rp: must be greater than 0/],
    ['zero roof height', a => { a.h_m = 0; }, /h_m: must be greater than 0/],
  ],
  overflowFields: ['wp_kn', 'h_m'],
};
