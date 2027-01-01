'use strict';

// Refused inputs and overflow fields for surface_pressure_masp (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['a mudline below total depth', a => { a.water_depth_ft = 21000; }, /water_depth_ft/],
    ['a shoe above the mudline', a => { a.shoe_depth_ft = 4000; }, /shoe_depth_ft must be below the mudline/],
    ['a shoe below total depth', a => { a.shoe_depth_ft = 21000; }, /shoe_depth_ft must not be deeper than total_depth_ft/],
    ['an influx longer than the hole below the mudline', a => { a.influx_height_ft = 16000; }, /influx_height_ft must not exceed/],
    ['pipe as large as the hole', a => { a.pipe_od_in = 12.25; }, /pipe_od_in must be less than hole_in/],
    ['an overbalance as large as the mud weight', a => { a.overbalance_ppg = 14; }, /overbalance_ppg must be less than mud_ppg/],
    ['a hydrocarbon fraction over 1', a => { a.hc_fraction = 1.5; }, /hc_fraction: must be at most 1/],
    ['no influx density', a => { delete a.influx_ppg; }, /influx_ppg: field required/],
    ['a field the engine does not take', a => { a.kick_intensity_ppg = 0.5; }, /unknown field/],
  ],
  overflowFields: ['total_depth_ft', 'mud_ppg'],
  // No code clause is confirmed: digitalmodel names textbooks and API Std 53 with editions not confirmed.
  uncited: true,
};
