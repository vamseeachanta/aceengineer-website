'use strict';

// Ballast or deballast time for a pump duty, or the duty per pump for a target time (screening).
// Port of digitalmodel.process_piping.floater_screen.ballast_time (digitalmodel #7720), time and duty only:
//   duty given     t = V / (n q)          [h], q per pump in m3/h
//   time given     q = V / (n t)          [m3/h per pump]
// Constant flow per pump: no pump curve, tank venting or head change. The engine's optional list-and-trim steps
// (list_trim) and suction NPSH check (suction_line) are not ported; their status is not established here.
const { RefusedInput } = require('./common');

const REFERENCES = [
  'Volume balance: time = volume moved / (number of pumps x flow per pump), constant flow per pump '
    + '(digitalmodel process_piping.floater_screen.ballast_time)',
];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['transfer_volume_m3'],
  properties: {
    transfer_volume_m3: { type: 'number', exclusiveMinimum: 0, maximum: 10000000, description: 'Volume to move [m3]' },
    number_of_pumps: { type: 'integer', minimum: 1, maximum: 100, description: 'Pumps running in parallel, default 1 [-]' },
    pump_flow_m3_h: { type: 'number', exclusiveMinimum: 0, maximum: 50000, description: 'Flow per pump; or target_time_h [m3/h]' },
    target_time_h: { type: 'number', exclusiveMinimum: 0, maximum: 10000, description: 'Target time; or pump_flow_m3_h [h]' },
  },
};

const unitChecks = [
  {
    field: 'pump_flow_m3_h', unit: 'm3/h', low: 1, high: 20000,
    basis: 'ballast pumps on floaters deliver from a few m3/h to a few thousand m3/h each',
    hint: 'A flow in m3/s must be multiplied by 3600; one in L/s by 3.6.',
  },
];

function compute(args) {
  const volume = args.transfer_volume_m3;
  const n = args.number_of_pumps === undefined ? 1 : args.number_of_pumps;
  const hasFlow = args.pump_flow_m3_h !== undefined;
  if (hasFlow === (args.target_time_h !== undefined)) {
    throw new RefusedInput('give exactly one of pump_flow_m3_h and target_time_h');
  }
  let perPump;
  let hours;
  if (hasFlow) {
    perPump = args.pump_flow_m3_h;
    hours = volume / (n * perPump);
  } else {
    hours = args.target_time_h;
    perPump = volume / (n * hours);
  }
  const result = {
    transfer_volume_m3: volume,
    number_of_pumps: n,
    pump_flow_m3_h: perPump,
    time_h: hours,
  };
  if (!Object.values(result).every(Number.isFinite)) {
    throw new RefusedInput('The ballast time falls outside the numeric range of this screen');
  }
  return {
    result,
    method: hasFlow
      ? 'time_h = transfer_volume_m3 / (number_of_pumps x pump_flow_m3_h), at a constant flow per pump.'
      : 'pump_flow_m3_h = transfer_volume_m3 / (number_of_pumps x target_time_h), at a constant flow per pump.',
    references: REFERENCES,
    assumptions: [
      'Every pump delivers the same constant flow for the whole transfer; no pump curve, tank venting or head change.',
      'The volume is the volume moved; tank capacity, unpumpable residue and stripping are the caller\'s.',
    ],
    validity_range: [
      'List and trim during the transfer and the suction NPSH check are not established by this tool; digitalmodel '
        + 'ballast_time and ballast_list_trim hold them.',
      'Tool limits are 0 to 10,000,000 m3, 1 to 100 pumps, 0 to 50,000 m3/h per pump and 0 to 10,000 h.',
    ],
    warnings: [
      'list and trim during the transfer not established: hydrostatics, tanks and fill steps are not inputs of this tool',
    ],
  };
}

const EXAMPLE = { transfer_volume_m3: 12000, number_of_pumps: 2, pump_flow_m3_h: 1500 };

module.exports = {
  name: 'ballast_time',
  title: 'Ballast or deballast time',
  description: 'Ballast or deballast time for a pump duty, or the flow per pump for a target time; constant flow.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.process_piping.floater_screen.ballast_time'],
  source: 'mcp-server/tools/ballast-time.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand arithmetic: 12,000 m3 moved by 2 pumps of 1,500 m3/h each takes 12,000 / 3,000 = 4.0 h; '
        + 'the same volume in 6 h with 2 pumps needs 1,000 m3/h per pump. No published worked example is pinned.',
    },
    known_limits: [
      'Constant flow per pump: no pump curve, head change or tank venting.',
      'List and trim during the transfer and the suction NPSH check are not ported.',
    ],
  },
  catalog: {
    label: { text: 'ballast time', intro: 'find how long a ballast transfer takes' },
    page: {
      summary: 'Time to ballast or deballast a volume with a number of pumps at a constant flow each, or the flow '
        + 'each pump must deliver to move the volume in a target time.',
      basis: 'volume balance at constant flow, as implemented by digitalmodel',
      example: 'A floater must move 12,000 cubic metres of ballast with 2 pumps of 1,500 cubic metres per hour '
        + 'each. How long does it take?',
    },
  },
};
