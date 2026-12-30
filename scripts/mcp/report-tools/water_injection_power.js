'use strict';

// Report entries for water_injection_power (format in README.md).
const { validate } = require('../../../mcp-server/validate');
const { inputSchema } = require('../../../mcp-server/tools/water-injection-power');

const resultSchema = {
  ...inputSchema,
  required: [...inputSchema.required, 'hydraulic_power_kw', 'shaft_power_kw'],
  properties: {
    ...inputSchema.properties,
    hydraulic_power_kw: { type: 'number', exclusiveMinimum: 0 },
    shaft_power_kw: { type: 'number', exclusiveMinimum: 0 },
  },
};

module.exports = {
  labels: {
    flow_m3_h: ['Volume flow', 'Q', 'm³/h'],
    pressure_rise_bar: ['Pressure rise', 'Δp', 'bar'],
    pump_efficiency: ['Pump efficiency', 'η', '—'],
    hydraulic_power_kw: ['Hydraulic power', 'P_h', 'kW'],
    shaft_power_kw: ['Shaft power', 'P_s', 'kW'],
  },
  plot: () => ({
    checked: i => `Power to pump ${i.flow_m3_h} m³/h of injection water`,
    still: 'the pump curve at the duty point, motor and drive losses, and kinetic and potential energy changes',
    limit: { none: 'No power limit was supplied. This estimate excludes pump shutoff.' },
    sweep: { input: 'flow_m3_h', span: [0.5, 1.5], y: 'shaft_power_kw' },
  }),
  answer: (i, r, n) => {
    // A saved reply can predate the positive-flow requirement.
    const problem = validate(inputSchema, i) || validate(resultSchema, r);
    if (problem) throw new Error(problem);
    return `Pumping ${n(r.flow_m3_h)} m³/h through ${n(r.pressure_rise_bar)} bar takes ${n(r.hydraulic_power_kw)} kW `
      + `of hydraulic power and ${n(r.shaft_power_kw)} kW at the pump shaft at ${n(r.pump_efficiency)} efficiency.`;
  },
};
