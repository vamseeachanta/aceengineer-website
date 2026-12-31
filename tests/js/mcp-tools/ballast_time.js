'use strict';

// Refused inputs and overflow fields for ballast_time (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing volume', a => { delete a.transfer_volume_m3; }, /transfer_volume_m3: field required/],
    ['zero volume', a => { a.transfer_volume_m3 = 0; }, /transfer_volume_m3: must be greater than 0/],
    ['zero pumps', a => { a.number_of_pumps = 0; }, /number_of_pumps: must be at least 1/],
    ['a fraction of a pump', a => { a.number_of_pumps = 1.5; }, /number_of_pumps/],
    ['flow above range', a => { a.pump_flow_m3_h = SENTINEL; }, /pump_flow_m3_h: must be at most 50000/],
    ['both a duty and a target time', a => { a.target_time_h = 4; }, /give exactly one of pump_flow_m3_h and target_time_h/],
    ['neither a duty nor a target time', a => { delete a.pump_flow_m3_h; }, /give exactly one of pump_flow_m3_h and target_time_h/],
    ['a field the tool does not take', a => { a.list_trim = {}; }, /unknown field/],
  ],
  overflowFields: ['transfer_volume_m3', 'pump_flow_m3_h'],
  // No code clause is applied: a volume balance, named in references.
  uncited: true,
};
