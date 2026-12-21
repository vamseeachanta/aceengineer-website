'use strict';

// digitalmodel #5502, well.drilling.rig_calcs. Keep the field and SI scales separate.
const { RefusedInput } = require('../tools/common');

const revision = '59d4a817607bc91fb3e852a58356cd2cd69dc93b';
const functions = [
  'pump_output', 'flow_from_spm', 'system_volumes', 'open_hole_capacity',
  'pipe_capacity', 'annular_capacity', 'pipe_displacement',
].map(fn => 'well.drilling.rig_calcs.' + fn);

const positive = description => ({ type: 'number', exclusiveMinimum: 0, description });
const group = (properties, required = Object.keys(properties)) =>
  ({ type: 'object', additionalProperties: false, properties, required });

function inputs(diameter, length, volume) {
  const pump = group({
    kind: { type: 'string', enum: ['triplex', 'duplex'], description: 'Single-acting triplex or double-acting duplex' },
    liner: positive(`Liner bore [${diameter}]`),
    stroke: positive(`Piston stroke [${diameter}]`),
    efficiency: { ...positive('Volumetric efficiency as a fraction [dimensionless]'), maximum: 1 },
    rod_diameter: positive(`Rod OD, required for duplex only [${diameter}]`),
  }, ['kind', 'liner', 'stroke', 'efficiency']);
  const section = group({
    length: positive(`Measured interval [${length}]`),
    hole_diameter: positive(`Nominal hole diameter or casing ID [${diameter}]`),
    pipe_od: positive(`Pipe outside diameter [${diameter}]`),
    pipe_id: positive(`Pipe inside diameter [${diameter}]`),
    washout_factor: { type: 'number', minimum: 1, description: 'Gross volume / nominal volume, 1 at gauge [dimensionless]' },
  });
  return {
    ...group({
      pump,
      volume_per_stroke: positive(`Known delivery instead of pump geometry [${volume}/stroke]`),
      spm: { type: 'number', minimum: 0, description: 'Pump rate [strokes/min]' },
      sections: { type: 'array', minItems: 1, items: section, description: 'Split at each hole or pipe size change' },
      surface_volume: { type: 'number', minimum: 0, description: `Active surface volume [${volume}]` },
    }, ['spm', 'sections', 'surface_volume']),
    oneOf: [{ required: ['pump'] }, { required: ['volume_per_stroke'] }],
  };
}

function crossCheck(args) {
  if (Object.keys(args).length !== 1) return 'Give exactly one complete group, field or si';
  const { pump, volume_per_stroke, sections } = args.field || args.si;
  if (Boolean(pump) === (volume_per_stroke !== undefined)) return 'Give exactly one of pump or volume_per_stroke';
  // The engine enforces these physical bounds exactly, even within the shared rounding tolerance.
  if (pump) {
    if (pump.efficiency > 1) return 'Enter efficiency as a fraction no greater than 1';
    if (pump.kind === 'duplex') {
      if (pump.rod_diameter === undefined) return 'A duplex requires rod_diameter';
      if (pump.rod_diameter >= pump.liner) return 'Use a rod_diameter smaller than the liner bore';
    } else if (pump.rod_diameter !== undefined) return 'Omit rod_diameter unless the pump is duplex';
  }
  for (const [index, row] of sections.entries()) {
    const path = `sections.${index}`;
    if (row.pipe_id >= row.pipe_od) return `${path} requires pipe_id smaller than pipe_od`;
    if (row.pipe_od >= row.hole_diameter) return `${path} requires pipe_od smaller than nominal hole_diameter even with washout`;
    if (row.washout_factor < 1) return `${path} requires washout_factor of at least 1`;
  }
  return null;
}

function checked(value, quantity) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RefusedInput(`${quantity} is outside the numeric range of this screen`);
  }
  return value;
}

function delivery({ kind, liner, stroke, efficiency, rod_diameter }, metric) {
  const swept = kind === 'triplex' ? 3 * liner * liner : 2 * (2 * liner * liner - rod_diameter * rod_diameter);
  return checked(Math.PI / 4 * swept * stroke * efficiency / (metric ? 1e9 : 42 * 231), 'Pump delivery');
}

function systemVolumes(sections, surface, metric) {
  const scale = metric ? 1e-6 : 12 / (42 * 231);
  // Factoring the difference of squares preserves small nominal clearances.
  function capacity(d, inner = 0, washout = 1) {
    const area = (d - inner) * (d + inner) + (washout - 1) * d * d;
    return checked(Math.PI / 4 * area * scale, 'Section capacity');
  }

  let pipe = 0, annulus = 0, steel = 0;
  const rows = sections.map(({ length, hole_diameter: hole, pipe_od: od, pipe_id: id, washout_factor: w }) => {
    const row = {
      hole: capacity(hole, 0, w), pipe: capacity(id), annulus: capacity(hole, od, w),
      open_end: capacity(od, id), closed_end: capacity(od),
    };
    pipe += checked(length * row.pipe, 'Pipe volume');
    annulus += checked(length * row.annulus, 'Annular volume');
    steel += checked(length * row.open_end, 'Open-end displacement');
    return row;
  });
  return {
    hole_volume: checked(annulus + steel + pipe, 'Gross hole volume'),
    pipe_volume: pipe, annular_volume: annulus,
    open_end_displacement: steel, closed_end_displacement: steel + pipe,
    total_volume: checked(pipe + annulus + surface, 'Active volume'),
    section_capacities: rows,
  };
}

function compute({ field, si }) {
  const a = field || si;
  const metric = Boolean(si);
  const volume = a.pump ? delivery(a.pump, metric) : a.volume_per_stroke;
  const flow = a.spm === 0 ? 0 : checked(volume * a.spm * (metric ? 1000 : 42), 'Flow rate');
  const warnings = [
    'Actual pump efficiency is not established without pump data. Check delivered volume per stroke under operating conditions.',
    'Actual washout is not established by nominal diameters. Check each measured interval against caliper or casing data.',
    'Use pipe and annular volumes for circulation time. Surface volume and tripping displacements are separate.',
  ];
  if (!a.spm) warnings.push('Zero strokes/min gives zero flow. Circulation time is not established until the pump runs.');
  const pumpMethod = a.pump
    ? 'Multiply stroke and efficiency by swept area. With piston area A and rod area R, use 3A for triplex or 2(2A − R) for duplex.'
    : 'Use the supplied delivered volume per stroke without another efficiency correction.';
  return {
    result: {
      volume_per_stroke: volume, flow_rate: flow,
      ...systemVolumes(a.sections, a.surface_volume, metric),
      volume_unit: metric ? 'm³' : 'bbl', volume_per_stroke_unit: metric ? 'm³/stroke' : 'bbl/stroke',
      flow_rate_unit: metric ? 'L/min' : 'US gal/min', capacity_unit: metric ? 'm³/m' : 'bbl/ft',
    },
    sensitivity: a.spm === 0 ? 'Sensitivity: not established.'
      : 'Sensitivity: At fixed delivery per stroke, a 10% rise in stroke rate increases flow by 10% and leaves system volumes unchanged.',
    method: pumpMethod + ' Flow equals delivery times strokes/min times ' + (metric ? '1000 L/m³.' : '42 US gal/bbl (231 in³/gal).')
      + ' Multiply circular areas by measured length. Apply washout to gross hole volume before subtracting closed-end displacement.'
      + ' Open-end displacement excludes the pipe bore. Active volume equals pipe bore plus annulus plus surface volume.',
    references: [
      'Fluid Facts Engineering Handbook, chapter 5, equations 5-8 to 5-14 (pump displacement and well volumes)',
      'NIST Handbook 44, Appendix C (volume and length units)',
    ],
    citations: functions.map(section => ({ code_id: 'digitalmodel', publisher: 'digitalmodel', revision, section })),
    assumptions: [
      'The stated delivery per stroke applies at the stated rate. Each section has uniform circular diameters.',
      'The active surface volume includes any active return line once. Both tripping displacements exclude surface equipment.',
    ],
    validity_range: [
      'Positive measured length and nominal hole diameter greater than pipe OD greater than pipe ID. Gross washout factor at least 1.',
      'Use positive delivery or positive liner and stroke with efficiency above 0 and at most 1. Only a duplex requires the rod diameter, which must be smaller than the liner bore.',
      'Stroke rate and active surface volume may be zero. Operating limits and well control are not established.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'pump_output_and_system_volumes',
  title: 'Pump output and system volumes (draft)',
  description: 'Draft. Give field or si, with pump geometry or known volume_per_stroke. Estimate flow, section capacities and volumes for circulation time.',
  inputSchema: {
    ...group({ field: inputs('in', 'ft', 'bbl'), si: inputs('mm', 'm', 'm³') }, []),
    minProperties: 1, maxProperties: 1,
  },
  crossCheck,
  unitChecks: [{
    note: a => a.si
      ? 'Use mm for diameters and piston stroke, m for measured lengths and m³/stroke for delivery.'
      : 'Use inches for diameters and piston stroke, ft for measured lengths and petroleum bbl/stroke for delivery.',
  }],
  compute,
  portedFrom: functions.map(section => 'digitalmodel.' + section),
  source: 'mcp-server/drafts/pump-output-and-system-volumes.js',
  links: {},
  reportReference: true,
  example: {
    field: {
      pump: { kind: 'triplex', liner: 6, stroke: 12, efficiency: 0.9 },
      spm: 100,
      sections: [
        { length: 100, hole_diameter: 10, pipe_od: 5, pipe_id: 4, washout_factor: 1 },
        { length: 50, hole_diameter: 8, pipe_od: 6, pipe_id: 2, washout_factor: 1.125 },
      ],
      surface_volume: 20,
    },
  },
  catalog: {
    label: { text: 'pump output and system volumes', intro: 'estimate pump flow and circulating volumes' },
    page: {
      summary: 'Delivered volume per stroke, flow, section capacities, tripping displacements and active system volume.',
      basis: 'Piston displacement or measured delivery and cylindrical well sections',
      example: 'Estimate flow and active volume for a 6 in triplex with a 12 in stroke at 90% efficiency and 100 strokes/min, a 5 in OD, 4 in ID pipe in 100 ft of 10 in casing ID at gauge and 20 bbl at surface.',
    },
  },
};
