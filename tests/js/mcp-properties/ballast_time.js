'use strict';

// Property spec for ballast_time; the format is in _helpers.js.
const { logUniform, pick } = require('./_helpers');

module.exports = {
  // Invented transfers: 10 m3 to 100,000 m3, 1 to 4 pumps of 20 m3/h to 5,000 m3/h each.
  cases: r => ({
    transfer_volume_m3: logUniform(r, 10, 100000),
    number_of_pumps: pick(r, [1, 2, 3, 4]),
    pump_flow_m3_h: logUniform(r, 20, 5000),
  }),
  dirs: {
    transfer_volume_m3: ['+time_h'],
    pump_flow_m3_h: ['-time_h'],
  },
  scale: [
    { by: { transfer_volume_m3: 2 }, expect: { time_h: 2 } },
    { by: { pump_flow_m3_h: 2 }, expect: { time_h: 0.5 } },
  ],
};
