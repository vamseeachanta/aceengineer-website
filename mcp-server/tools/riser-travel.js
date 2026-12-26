'use strict';

// Riser travel at the tensioner: set-down, stretch, up and down travel and the margin to each stop.
// Port of digitalmodel.drilling_riser.heave_response.riser_travel (PRO-146, digitalmodel #5476), in the same
// order of arithmetic and with the same refusals.
//   set_down(X) = L - sqrt(L^2 - X^2), evaluated as X (X/L) / (1 + sqrt(((L-X)/L)(1 + X/L)))
//   down_travel = set_down(X_steady + X_dynamic) + heave + tide + draft_change
//   up_travel   = heave + tide + draft_change (+ stretch when the neutral position is untensioned)
//   stretch     = (T_top L - w L^2 / 2) / EA;  bottom_tension = T_top - w L
//   margin      = available - demand; a negative margin is a FAIL, stated in words.
const { RefusedInput, listSchema } = require('./common');

const BASES = ['tensioned', 'untensioned'];

// Repeated field shapes, shared in the listed schema through local references (common.js listSchema).
const offset = { type: 'number', minimum: 0, maximum: 1000, description: '[m]' };
const travel = { type: 'number', minimum: 0, maximum: 30, description: '[m]' };
const metres15 = { type: 'number', minimum: 0, maximum: 15, description: '[m]' };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['riser_length_m', 'top_tension_n', 'weight_in_water_n_m', 'axial_stiffness_n',
    'steady_offset_m', 'dynamic_offset_m', 'heave_amplitude_m', 'tide_amplitude_m',
    'draft_change_m', 'up_travel_available_m', 'down_travel_available_m', 'neutral_position_basis'],
  properties: {
    riser_length_m: { type: 'number', exclusiveMinimum: 0, maximum: 5000, description: '[m]' },
    top_tension_n: { type: 'number', exclusiveMinimum: 0, maximum: 2e7, description: 'Effective [N]' },
    weight_in_water_n_m: { type: 'number', minimum: -5000, maximum: 20000, description: 'Positive down [N/m]' },
    axial_stiffness_n: { type: 'number', exclusiveMinimum: 0, maximum: 1e11, description: 'EA [N]' },
    steady_offset_m: offset,
    dynamic_offset_m: offset,
    heave_amplitude_m: travel,
    tide_amplitude_m: metres15,
    draft_change_m: metres15,
    up_travel_available_m: travel,
    down_travel_available_m: travel,
    neutral_position_basis: { type: 'string', enum: BASES, description: 'Neutral position [-]' },
  },
};

const plain = value => Number(value.toPrecision(6)).toLocaleString('en-US', { maximumFractionDigits: 6 });
// Python format(x, '.3g'): three significant figures, trailing zeros removed, exponent below 1e-4.
function formatG3(x) {
  const exponent = Math.floor(Math.log10(Math.abs(x)));
  if (exponent < -4 || exponent >= 3) {
    const [mantissa, power] = x.toExponential(2).split('e');
    const sign = power[0] === '-' ? '-' : '+';
    const digits = power.replace(/^[+-]/, '').padStart(2, '0');
    return `${Number(mantissa)}e${sign}${digits}`;
  }
  return String(Number(x.toPrecision(3)));
}

// heave_response._travel_text: keep the direction of a sub-millimetre margin visible.
const travelText = d => (d > 0 && d < 0.0005 ? formatG3(d) : d.toFixed(3));

function crossCheck(args) {
  if (args.steady_offset_m + args.dynamic_offset_m >= args.riser_length_m) {
    return 'steady_offset_m: steady_offset_m + dynamic_offset_m must be less than riser_length_m';
  }
  return null;
}

// heave_response._set_down: factored so a near-full offset does not lose precision.
function setDown(length, offset) {
  const ratio = offset / length;
  return offset * ratio / (1 + Math.sqrt((length - offset) / length * (1 + ratio)));
}

function compute(args) {
  const length = args.riser_length_m;
  const weight = args.weight_in_water_n_m;
  const bottom = args.top_tension_n - weight * length;
  if (!(bottom > 0)) {
    throw new RefusedInput(`top_tension_n ${plain(args.top_tension_n)} N does not carry the riser's weight in water `
      + `(${plain(weight * length)} N over ${plain(length)} m); the bottom tension would be ${plain(bottom)} N. `
      + 'Raise top_tension_n above the submerged weight, or check weight_in_water_n_m (per metre, in water, not in air)');
  }
  const setDownSteady = setDown(length, args.steady_offset_m);
  const setDownTotal = setDown(length, args.steady_offset_m + args.dynamic_offset_m);
  const meanTension = args.top_tension_n - weight * length / 2;
  const stretch = meanTension / args.axial_stiffness_n * length;
  const stretchUp = args.neutral_position_basis === 'untensioned' ? stretch : 0;
  const upParts = {
    heave_m: args.heave_amplitude_m,
    tide_m: args.tide_amplitude_m,
    draft_change_m: args.draft_change_m,
    stretch_m: stretchUp,
  };
  const downParts = {
    set_down_m: setDownTotal,
    heave_m: args.heave_amplitude_m,
    tide_m: args.tide_amplitude_m,
    draft_change_m: args.draft_change_m,
  };
  const up = Object.values(upParts).reduce((a, b) => a + b, 0);
  const down = Object.values(downParts).reduce((a, b) => a + b, 0);
  if (![setDownTotal, stretch, up, down].every(Number.isFinite)) {
    throw new RefusedInput('The travel budget falls outside the numeric range of this screen');
  }
  const upMargin = args.up_travel_available_m - up;
  const downMargin = args.down_travel_available_m - down;
  const failures = [];
  if (upMargin < 0) failures.push(`travel past the up stop by ${travelText(-upMargin)} m`);
  if (downMargin < 0) failures.push(`travel past the down stop by ${travelText(-downMargin)} m`);
  const verdict = failures.length
    ? `FAIL: ${failures.join('; ')}`
    : `PASS: margin ${travelText(upMargin)} m to the up stop and ${travelText(downMargin)} m to the down stop`;

  const warnings = [];
  if (args.dynamic_offset_m === 0) {
    warnings.push('dynamic_offset_m is zero, so the set-down carries the mean offset only. Add the wave-frequency offset '
      + 'to see the peak set-down.');
  }
  if (args.neutral_position_basis === 'tensioned' && stretch > Math.min(args.up_travel_available_m, 1)) {
    warnings.push(`The static stretch is ${plain(stretch)} m and is not counted in the up-travel, because the neutral position `
      + 'is given as tensioned (the stretch is already taken up). Give untensioned where the stroke is measured on a slack riser.');
  }

  return {
    result: {
      set_down_steady_m: setDownSteady,
      set_down_total_m: setDownTotal,
      static_stretch_m: stretch,
      stretch_in_up_travel_m: stretchUp,
      bottom_tension_n: bottom,
      up_parts_m: upParts,
      down_parts_m: downParts,
      up_travel_m: up,
      down_travel_m: down,
      up_travel_available_m: args.up_travel_available_m,
      down_travel_available_m: args.down_travel_available_m,
      up_margin_m: upMargin,
      down_margin_m: downMargin,
      governing_direction: downMargin <= upMargin ? 'down' : 'up',
      verdict,
    },
    method: 'Set-down of the top of a straight riser of fixed length L under platform offset X is the vertical drop '
      + 'L - sqrt(L^2 - X^2), evaluated as X (X/L) / (1 + sqrt(((L-X)/L)(1 + X/L))). Down-travel = set-down of the steady plus '
      + 'dynamic offset + heave + tide + draft change. Up-travel = heave + tide + draft change, plus the static stretch '
      + '(T_top L - w L^2 / 2) / EA when the neutral position is untensioned. Margin = available travel - travel demanded; a '
      + 'negative margin is a FAIL. Bottom tension = T_top - w L.',
    references: [
      'Set-down from Pythagoras on a straight riser of fixed length; static stretch from Hooke\'s law with the effective '
        + 'tension falling linearly by the weight in water, as implemented by digitalmodel riser_travel',
    ],
    assumptions: [
      'The steady and dynamic offsets add to one peak offset before set-down, because set-down is not linear in offset.',
      'Heave, tide and draft change are single amplitudes applied in both directions, and every part adds arithmetically: '
        + 'their peaks are taken to coincide. This is an upper bound on the travel, not a time history.',
      'Down-travel is the riser moving down relative to the deck (set-down, deck heave up, tide up, draft decrease); '
        + 'up-travel is the riser moving up relative to the deck (deck heave down, tide down, draft increase, and the stretch '
        + 'when the neutral position is untensioned).',
      args.neutral_position_basis === 'untensioned'
        ? `The neutral position is untensioned, so the static stretch of ${plain(stretch)} m is counted in the up-travel.`
        : 'The neutral position is tensioned, so the static stretch is already taken up and is not counted in the up-travel.',
      `Tensioner tension is constant at ${plain(args.top_tension_n)} N: the stretch does not change with offset or heave.`,
    ],
    validity_range: [
      'Straight riser, linear elasticity, no riser bending, no tensioner stiffness or spring rate, no time phasing between the parts.',
      'Stroke feasibility screening from the geometry and amplitudes the user states. It approves no design and sets no '
        + 'tensioner stroke, and it is no substitute for a dynamic analysis of the riser and tensioner.',
      'Tool limits: riser to 5,000 m, top tension to 2e7 N, EA to 1e11 N, offsets to 1,000 m, heave to 30 m, tide and draft '
        + 'change to 15 m, available travel to 30 m.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'weight_in_water_n_m', unit: 'N/m', low: 300, high: 6000,
    basis: 'a marine riser with buoyancy weighs roughly 0.3 to 6 kN per metre in water',
    hint: 'A weight in kN/m must be multiplied by 1,000; a mass in kg/m by about 9.80665 and then reduced for buoyancy. '
      + 'A buoyant riser section with net uplift is negative and the result stands.',
  },
  {
    field: 'axial_stiffness_n', unit: 'N', low: 1e8, high: 2e10,
    basis: 'EA of a steel riser joint is about 1e8 to 2e10 N (A of 0.01 to 0.1 m2 at E = 2.07e11 Pa)',
    hint: 'EA in kN must be multiplied by 1,000, and in MN by 1e6.',
  },
  {
    field: 'top_tension_n', unit: 'N', low: 2e5, high: 1.5e7,
    basis: 'top tensions of marine risers run from about 200 kN to 15 MN',
    hint: 'A tension in kN must be multiplied by 1,000; in tonnes-force by 9,806.65; in kips by 4,448.22.',
  },
];

// Invented riser: 1,500 m at 3 MN top tension, 1.2 kN/m in water, EA 2.4 GN, 45 m mean and 15 m dynamic offset.
const EXAMPLE = {
  riser_length_m: 1500,
  top_tension_n: 3e6,
  weight_in_water_n_m: 1200,
  axial_stiffness_n: 2.4e9,
  steady_offset_m: 45,
  dynamic_offset_m: 15,
  heave_amplitude_m: 3.5,
  tide_amplitude_m: 1.2,
  draft_change_m: 0.8,
  up_travel_available_m: 7.5,
  down_travel_available_m: 9,
  neutral_position_basis: 'tensioned',
};

module.exports = {
  name: 'riser_travel',
  title: 'Riser travel at the tensioner',
  description: 'Riser travel at the tensioner (m), each part, margin to each stop. Screening only.',
  inputSchema,
  listSchema: listSchema(inputSchema, { m_offset: offset, m_travel: travel, m_15: metres15 }),
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.drilling_riser.heave_response.riser_travel'],
  source: 'mcp-server/tools/riser-travel.js',
  links: {},
  example: EXAMPLE,
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: { text: 'riser travel at the tensioner', intro: 'find the riser travel at the tensioner and the margin to each stop' },
    page: {
      summary: 'Up and down travel of a riser at the tensioner from the platform offset, heave, tide and draft change, with '
        + 'the set-down and the static stretch, and the margin to the up and down stops. A negative margin reads FAIL in words. '
        + 'Screening only; no dynamic or tensioner-stiffness check.',
      basis: 'set-down from Pythagoras and stretch from Hooke\'s law, as implemented by digitalmodel riser_travel',
      example: 'An invented riser is 1,500 m long at 3 MN top tension, weighs 1.2 kN per metre in water and has EA of 2.4 GN. '
        + 'The platform sits 45 m off with 15 m more in waves, heave is 3.5 m, tide 1.2 m and draft change 0.8 m, against 7.5 m '
        + 'of up travel and 9 m of down travel. Give the travel and the margin to each stop.',
    },
  },
};
