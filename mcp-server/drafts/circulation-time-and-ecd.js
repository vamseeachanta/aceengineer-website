'use strict';

// digitalmodel #5502, well.drilling.rig_calcs.circulation_times and ecd.
const { RefusedInput } = require('../tools/common');

const revision = '59d4a817607bc91fb3e852a58356cd2cd69dc93b';
const sections = ['well.drilling.rig_calcs.circulation_times', 'well.drilling.rig_calcs.ecd'];

function inputs(volume, density, depth, pressure) {
  const properties = {
    pipe_volume: { type: 'number', exclusiveMinimum: 0, description: `Inside pipe to bit [${volume}]` },
    annular_volume: { type: 'number', exclusiveMinimum: 0, description: `Bit to wellhead [${volume}]` },
    return_line_volume: { type: 'number', minimum: 0, description: `Wellhead to sample point [${volume}]` },
    volume_per_stroke: { type: 'number', exclusiveMinimum: 0, description: `Delivered pump volume [${volume}/stroke]` },
    spm: { type: 'number', exclusiveMinimum: 0, description: 'Pump rate [strokes/min]' },
    mud_weight: { type: 'number', exclusiveMinimum: 0, description: `Mud density [${density}]` },
    tvd: { type: 'number', exclusiveMinimum: 0, description: `True vertical depth [${depth}]` },
    annular_pressure_loss: { type: 'number', minimum: 0, description: `Annular friction alone at this rate [${pressure}]` },
  };
  return { type: 'object', additionalProperties: false, required: Object.keys(properties), properties };
}

function compute({ field, si }) {
  const a = field || si;
  function transit(volume) {
    const strokes = volume / a.volume_per_stroke;
    const minutes = strokes / a.spm;
    if (!Number.isFinite(strokes) || !Number.isFinite(minutes) || strokes <= 0 || minutes <= 0) {
      throw new RefusedInput('Fluid transit is outside the numeric range. Check volumes, volume_per_stroke and spm');
    }
    return { strokes, minutes };
  }

  const down = transit(a.pipe_volume);
  const up = transit(a.annular_volume);
  const lag = transit(a.annular_volume + a.return_line_volume);
  const factor = si ? 9.80665 / 1000 : 0.052;
  const ecd = a.mud_weight + a.annular_pressure_loss / (factor * a.tvd);
  if (!Number.isFinite(ecd)) {
    throw new RefusedInput('ECD is outside the numeric range. Check mud_weight, annular_pressure_loss and tvd');
  }
  const warnings = [
    'Fluid transit excludes losses and cuttings slip. Cuttings arrival is not established.',
    'Use only annular friction loss at the stated pump rate. Fracture margin and well control are not established.',
  ];
  if (a.annular_pressure_loss === 0) {
    warnings.push('Zero annular pressure loss makes ECD equal to mud weight. Verify the zero loss at this pump rate.');
  }

  return {
    result: {
      surface_to_bit_strokes: down.strokes, surface_to_bit_min: down.minutes,
      bottoms_up_strokes: up.strokes, bottoms_up_min: up.minutes,
      lag_strokes: lag.strokes, lag_min: lag.minutes,
      ecd, ecd_unit: si ? 'kg/m³' : 'ppg',
    },
    method: 'Divide each volume by delivered volume per stroke. Use the pipe, the annulus and the annulus plus return line in that order. '
      + 'Divide unrounded strokes by strokes/min for surface-to-bit, bottoms-up and bit-to-sample times. '
      + 'ECD = mud weight + annular pressure loss / (factor × TVD). '
      + (si ? 'Use 9.80665 m/s² divided by 1000 for pressure in kPa.' : 'Use the rounded field factor 0.052 psi/ft per ppg.'),
    references: [
      'Fluid Facts Engineering Handbook (Baker Hughes), chapter 5, equations 5-8 to 5-14 (volumes and circulation); chapter and equation numbers assumed from the engine docstring, not checked against a publisher copy',
      'Bourgoyne et al., Applied Drilling Engineering, chapter 4 (circulating pressure)',
    ],
    citations: [
      { code_id: 'digitalmodel', publisher: 'digitalmodel', revision, section: sections[0],
        note: 'The return line adds only to sample lag. Fractional strokes are retained.' },
      { code_id: 'digitalmodel', publisher: 'digitalmodel', revision, section: sections[1],
        note: 'The supplied loss excludes the drillstring, bit and motor. The field coefficient is rounded.' },
    ],
    assumptions: [
      'The system is full, mud density is uniform and delivered volume per stroke and pump rate stay constant.',
      'The supplied loss applies from the point at the stated TVD up the annulus to the surface.',
    ],
    validity_range: [
      'Pipe and annular volumes, pump delivery, stroke rate, mud weight and true vertical depth must be positive.',
      'Return-line volume and annular pressure loss may be zero. Use true vertical depth for ECD, never measured length.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'circulation_time_and_ecd',
  title: 'Circulation time and equivalent circulating density (draft)',
  description: 'Draft. Give exactly one group, field or si. Fluid transit to bit, bottoms-up and sample lag (strokes, min), ECD (ppg or kg/m³).',
  inputSchema: {
    type: 'object', additionalProperties: false, minProperties: 1, maxProperties: 1,
    properties: {
      field: inputs('bbl', 'ppg', 'ft', 'psi'),
      si: inputs('m³', 'kg/m³', 'm', 'kPa'),
    },
  },
  crossCheck: a => Object.keys(a).length === 1 ? null : 'Give exactly one complete group, field or si',
  unitChecks: [{
    note: a => a.si
      ? 'Use m³ throughout, including m³/stroke. Pressure loss is in kPa.'
      : 'Use petroleum bbl throughout, including bbl/stroke. Pressure loss is in psi.',
  }],
  compute,
  portedFrom: sections.map(section => 'digitalmodel.' + section),
  source: 'mcp-server/drafts/circulation-time-and-ecd.js',
  links: {},
  example: {
    field: {
      pipe_volume: 20, annular_volume: 75, return_line_volume: 2.5, volume_per_stroke: 0.1,
      spm: 50, mud_weight: 10, tvd: 5000, annular_pressure_loss: 260,
    },
  },
  catalog: {
    label: { text: 'circulation time and ECD', intro: 'estimate fluid transit time and circulating density' },
    page: {
      summary: 'Fluid strokes and minutes to the bit, wellhead and sample point, plus equivalent circulating density.',
      basis: 'Delivered volume per stroke and annular pressure loss at true vertical depth',
      example: 'Find transit times and ECD for 20 bbl inside pipe, 75 bbl in the annulus, 2.5 bbl to the sampler, 0.1 bbl/stroke at 50 strokes/min, 10 ppg mud, 5000 ft TVD and 260 psi annular loss.',
    },
  },
};
