'use strict';

// Property spec for water_injection_power; the format is in _helpers.js.
const { logUniform } = require('./_helpers');

module.exports = {
  // Invented duties: 5 m3/h to 5,000 m3/h, 5 bar to 400 bar, efficiency 0.3 to 0.9.
  cases: r => ({
    flow_m3_h: logUniform(r, 5, 5000),
    pressure_rise_bar: logUniform(r, 5, 400),
    pump_efficiency: logUniform(r, 0.3, 0.9),
  }),
  dirs: {
    flow_m3_h: ['+hydraulic_power_kw', '+shaft_power_kw'],
    pressure_rise_bar: ['+hydraulic_power_kw', '+shaft_power_kw'],
    pump_efficiency: ['-shaft_power_kw'],
  },
  scale: [
    { by: { flow_m3_h: 2 }, expect: { hydraulic_power_kw: 2, shaft_power_kw: 2 } },
    { by: { pump_efficiency: 0.5 }, expect: { shaft_power_kw: 2 } },
  ],
};
