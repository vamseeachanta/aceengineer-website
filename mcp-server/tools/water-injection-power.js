'use strict';

// Water-injection pump hydraulic and shaft power for a stated duty (screening).
// Port of digitalmodel.field_development.facility_sizing.water_injection_pump_power (#823):
//   hydraulic power  P_h = delta_p Q / 1000   [kW], delta_p in Pa, Q in m3/s
//   shaft power      P_s = P_h / eta          [kW]
// The tool takes the flow in m3/h and the pressure rise in bar (1 bar = 1e5 Pa) and converts them only.
// Pressure work only: kinetic and potential energy changes, and motor and drive losses, are excluded.
const { RefusedInput } = require('./common');
const { validate } = require('../validate');

const PA_PER_BAR = 1e5;
const S_PER_H = 3600;

const REFERENCES = [
  'Pump power from pressure work, P = delta_p Q, and pump efficiency = hydraulic power / shaft power: '
    + 'US DOE, Improving Pumping System Performance, 2nd ed., Section 1, "System Operating Costs" '
    + '(https://www.energy.gov/sites/prod/files/2014/05/f16/pump.pdf), as cited by digitalmodel '
    + 'field_development.facility_sizing',
];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['flow_m3_h', 'pressure_rise_bar', 'pump_efficiency'],
  properties: {
    flow_m3_h: { type: 'number', exclusiveMinimum: 0, maximum: 50000, description: 'Positive water flow through the pump [m3/h]' },
    pressure_rise_bar: {
      type: 'number', exclusiveMinimum: 0, maximum: 2000, description: 'Discharge minus suction pressure [bar]',
    },
    pump_efficiency: {
      type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Pump efficiency at the duty point, no default [-]',
    },
  },
};

const unitChecks = [
  {
    field: 'flow_m3_h', unit: 'm3/h', low: 1, high: 20000,
    basis: 'water-injection pumps deliver from a few m3/h to some thousands of m3/h each',
    hint: 'A flow in m3/s must be multiplied by 3600; one in bbl/d by 0.0066245.',
  },
  {
    field: 'pressure_rise_bar', unit: 'bar', low: 1, high: 700,
    basis: 'injection pumps raise water pressure by some bar to a few hundred bar',
    hint: 'A pressure in MPa must be multiplied by 10; one in psi by 0.0689476.',
  },
];

function compute(args) {
  // Direct callers must also supply a positive-flow duty. A running pump can draw power at shutoff.
  const problem = validate(inputSchema, args);
  if (problem) throw new RefusedInput(problem);
  const flowM3S = args.flow_m3_h / S_PER_H;
  const pressurePa = args.pressure_rise_bar * PA_PER_BAR;
  const hydraulic = pressurePa * flowM3S / 1000;
  const shaft = hydraulic / args.pump_efficiency;
  if (hydraulic === 0 || !Number.isFinite(shaft)) {
    throw new RefusedInput('The pump power falls outside the numeric range of this screen');
  }
  const result = {
    flow_m3_h: args.flow_m3_h,
    pressure_rise_bar: args.pressure_rise_bar,
    pump_efficiency: args.pump_efficiency,
    hydraulic_power_kw: hydraulic,
    shaft_power_kw: shaft,
  };
  return {
    result,
    method: 'hydraulic_power_kw = pressure rise [Pa] x flow [m3/s] / 1000; shaft_power_kw = hydraulic_power_kw / '
      + 'pump_efficiency. Flow in m3/h is divided by 3600 and pressure rise in bar multiplied by 100,000.',
    references: REFERENCES,
    assumptions: [
      'Steady incompressible flow; only pressure work is counted. Kinetic and potential energy changes are neglected.',
      'The pressure rise and the efficiency are the caller\'s, at the duty point; the tool selects no pump.',
    ],
    validity_range: [
      'Motor, drive and gearbox losses are excluded: the shaft power is the pump input, not the electrical demand.',
      'Flow must be in (0, 50,000] m3/h, pressure rise in (0, 2,000] bar and pump_efficiency in (0, 1].',
      'The duty-point efficiency cannot establish shaft power at shutoff.',
    ],
    warnings: [
      'motor and drive losses not included: electrical demand is not established by this tool',
    ],
  };
}

const EXAMPLE = { flow_m3_h: 72, pressure_rise_bar: 200, pump_efficiency: 0.8 };

module.exports = {
  name: 'water_injection_power',
  title: 'Water-injection pump power',
  description: 'Hydraulic and shaft power of a water-injection pump from flow, pressure rise and pump efficiency.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.field_development.facility_sizing.water_injection_pump_power'],
  source: 'mcp-server/tools/water-injection-power.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand arithmetic: 72 m3/h = 0.02 m3/s at 200 bar = 20 MPa gives 20e6 x 0.02 / 1000 = 400 kW '
        + 'hydraulic and 400 / 0.8 = 500 kW shaft, the digitalmodel test case. No published worked example is pinned.',
    },
    known_limits: [
      'Positive flow only. Shaft power at shutoff is unknown.',
      'Pressure work only: no kinetic or potential energy change.',
      'Motor and drive losses are excluded; the pump is not selected.',
    ],
  },
  catalog: {
    label: { text: 'water-injection pump power', intro: 'find the power a water-injection pump needs' },
    page: {
      summary: 'Hydraulic power and pump shaft power for a stated water flow, pressure rise and pump efficiency.',
      basis: 'pressure work and pump efficiency, as implemented by digitalmodel',
      example: 'A water-injection pump moves 72 cubic metres per hour with a pressure rise of 200 bar at a pump efficiency of 0.8. '
        + 'What shaft power does it need?',
    },
  },
};
