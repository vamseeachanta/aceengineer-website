'use strict';

const { toolNamed, uniform } = require('./_helpers');

module.exports = {
  cases: r => ({
    ...toolNamed('fire_pump_redundancy').example,
    demand_m3_h: uniform(r, 100, 600), pump_discharge_pressure_kpa: uniform(r, 400, 1400),
    density_kg_m3: uniform(r, 990, 1030),
  }),
  dirs: {
    demand_m3_h: ['+pump_redundancy.required_flow_m3_h', '+pump_redundancy.shortfall'],
    pump_discharge_pressure_kpa: ['+pump_redundancy.required_head_m', '+pump_redundancy.shortfall'],
    density_kg_m3: ['-pump_redundancy.required_head_m', '-pump_redundancy.shortfall'],
  },
  scale: [
    { by: { demand_m3_h: 2 }, expect: { 'pump_redundancy.required_flow_m3_h': 2 } },
    { by: { pump_discharge_pressure_kpa: 2 }, expect: { 'pump_redundancy.required_head_m': 2 } },
  ],
};
