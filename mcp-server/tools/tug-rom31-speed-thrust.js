'use strict';

// Ahead thrust of a tug against its speed by ROM 3.1-99 Figure 5.05 (2000 CV tug, six propulsion systems).
// Port of digitalmodel.tug.rom31_speed_thrust.ahead_thrust_at_speed (#8007, #8036, part of digitalmodel#7718), with
// the same readings and order of arithmetic. Values and figure locators of ROM 3.1-99 only.

const { pyRound } = require('../numeric');
const { validate } = require('../validate');
const { RefusedInput } = require('./common');

const ROM = 'Puertos del Estado ROM 3.1-99 (Spanish edition): Figure 5.05, p. 154';

// rom31_speed_thrust.LEGEND: the Figure 5.05 legend (Spanish) by curve key.
const LEGEND = {
  fixed_pitch: '1. Hélices de paso fijo',
  controllable_pitch: '2. Hélices de paso variable',
  fixed_pitch_nozzle: '3. Hélices de paso fijo con tobera',
  controllable_pitch_nozzle: '4. Hélices de paso variable con tobera',
  schottel: '5. Sistema Schottel',
  voith_schneider: '6. Sistema Voith-Schneider',
};

// rom31_speed_thrust.CURVES: digitised separate curves, [speed %, thrust %], 0 to 55 % speed.
const CURVES = {
  fixed_pitch: [[0, 99.7], [5, 98.5], [10, 97.4], [15, 95.9], [20, 94.1], [25, 92.1],
    [30, 89.4], [35, 87.2], [40, 84.4], [45, 81.4], [50, 77.9], [55, 74.0]],
  controllable_pitch: [[0, 107.3], [5, 105.9], [10, 104.7], [15, 102.6], [20, 100.9],
    [25, 98.6], [30, 95.7], [35, 93.4], [40, 89.2], [45, 86.4], [50, 83.3], [55, 78.4]],
  fixed_pitch_nozzle: [[0, 116.9], [5, 114.7], [10, 112.0], [15, 110.4], [20, 106.7],
    [25, 104.3], [30, 101.4], [35, 96.9], [40, 93.5], [45, 89.5], [50, 84.3], [55, 79.1]],
  controllable_pitch_nozzle: [[0, 125.1], [5, 122.6], [10, 120.6], [15, 117.4],
    [20, 114.2], [25, 111.4], [30, 107.9], [35, 104.3], [40, 101.0], [45, 96.4], [50, 90.6], [55, 85.8]],
  schottel: [[0, 89.8], [5, 88.6], [10, 87.9], [15, 86.2], [20, 84.2], [25, 83.2],
    [30, 81.0], [35, 78.2], [40, 75.2], [45, 73.5], [50, 70.5], [55, 66.3]],
  // Curve 6 has a dash gap at 35 %, so it has no station there.
  voith_schneider: [[0, 82.2], [5, 81.6], [10, 81.0], [15, 80.5], [20, 79.0], [25, 77.7],
    [30, 75.7], [40, 72.5], [45, 69.5], [50, 67.0], [55, 63.9]],
};

// rom31_speed_thrust.CURVE_UNCERTAINTY_PERCENT and COMMON_UNCERTAINTY_PERCENT: reading uncertainty, points of thrust.
const CURVE_UNCERTAINTY = 1.0;
const COMMON_UNCERTAINTY = 1.5;

// rom31_speed_thrust.BAND: band of all lines where they bunch, [speed %, lowest %, highest %].
const BAND = [[55, 63.9, 85.8], [60, 61.0, 81.2], [62.5, 58.5, 78.4], [65, 56.6, 74.5],
  [67.5, 55.8, 72.0], [70, 52.2, 68.7], [72.5, 50.9, 65.1], [75, 47.6, 60.7],
  [77.5, 45.2, 57.5], [80, 42.2, 53.0], [82.5, 39.3, 48.7], [85, 36.2, 43.6],
  [87.5, 32.8, 37.7], [90, 29.9, 29.9]];

// rom31_speed_thrust.COMMON: one line for all propulsion systems, [speed %, thrust %].
const COMMON = [[90, 29.9], [92.5, 25.4], [95, 19.2], [97.5, 12.3], [100, 0.0]];

// rom31_speed_thrust._GAPS, word for word.
const GAPS = [
  'Figure 5.05 is drawn for a 2000 CV tug; other powers are not covered by the figure',
  'the reference speed for 100 % is not stated in the figure (thrust is zero there): not established',
  'the curves give ahead thrust; push in push mode and thrust in other directions are not established by this source',
];
const BAND_GAP = 'from 55 % to 90 % speed the six curves bunch and cross within the line widths: the single-curve '
  + 'value is not resolved; band_percent spans the lowest to the highest line';

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['propeller', 'speed_fraction'],
  properties: {
    propeller: { enum: Object.keys(LEGEND), title: 'ROM 3.1-99 Figure 5.05 curve', description: 'ROM 3.1-99 Figure 5.05 propulsion system curve' },
    speed_fraction: {
      type: 'number', minimum: 0, maximum: 1,
      title: 'Tug speed / figure 100 % speed [-]',
      description: 'Tug speed as a fraction of the figure 100 % speed [-]',
    },
    bollard_pull_t: {
      type: 'number', exclusiveMinimum: 0, maximum: 500,
      title: 'Optional zero-speed pull [t] for thrust in t',
      description: 'Optional bollard pull of the tug at zero speed [t]; the thrust in t is given when it is set',
    },
  },
};

// All inputs are bounded by the schema.
function crossCheck() {
  return null;
}

// rom31_speed_thrust._interp: linear between the two stations that hold x.
function interp(pts, x) {
  for (let i = 0; i + 1 < pts.length; i += 1) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    if (x0 <= x && x <= x1) return y0 + (x - x0) / (x1 - x0) * (y1 - y0);
  }
  throw new Error('unreachable');
}

// A Figure 5.05 propeller key, finite speed fraction in [0, 1] and optional finite pull in (0, 500] t.
// The schema allows the shared relative tolerance at inclusive bounds.
function compute(a) {
  const problem = validate(inputSchema, a);
  if (problem) throw new RefusedInput(problem);

  // Clamp a tolerated overrun before rounding the percentage to nine places, ties to even.
  const x = pyRound(Math.min(a.speed_fraction, 1) * 100, 9);
  const bp = a.bollard_pull_t === undefined ? null : a.bollard_pull_t;
  const curve = CURVES[a.propeller];
  const start = curve[0][1];
  const warnings = [...GAPS];
  const base = {
    propeller: a.propeller,
    legend: LEGEND[a.propeller],
    speed_percent: x,
    zero_speed_thrust_percent: start,
  };
  let result;
  if (x <= curve[curve.length - 1][0] || x >= COMMON[0][0]) {
    const digitised = x <= curve[curve.length - 1][0];
    const pct = digitised ? interp(curve, x) : interp(COMMON, x);
    const frac = pct / start;
    result = {
      ...base,
      thrust_percent: pct,
      fraction_of_own_bollard_pull: frac,
      thrust_t: bp === null ? null : bp * frac,
      uncertainty_percent: digitised ? CURVE_UNCERTAINTY : COMMON_UNCERTAINTY,
      band_percent_low: null,
      band_percent_high: null,
      status: digitised ? 'digitised' : 'common',
    };
  } else {
    result = {
      ...base,
      thrust_percent: null,
      fraction_of_own_bollard_pull: null,
      thrust_t: null,
      uncertainty_percent: null,
      band_percent_low: interp(BAND.map(([s, lo]) => [s, lo]), x),
      band_percent_high: interp(BAND.map(([s, , hi]) => [s, hi]), x),
      status: 'band',
    };
    warnings.push(BAND_GAP);
  }
  return {
    result,
    method: 'ROM 3.1-99 Figure 5.05 (p. 154) compares ahead thrust against speed for six propulsion systems on a '
      + '2000 CV tug. From 0 to 55 % speed, the tool interpolates linearly between readings from the scanned '
      + 'figure (±1.0 point). Stations are normally 5 percentage points apart. In the digitised data, '
      + 'curve 6 (Voith-Schneider) has no station at 35 % speed, so the tool '
      + 'interpolates across the 10-point gap from 30 % to 40 %. Between 55 % and 90 % only the band of all '
      + 'six curves is resolved. From 90 % to 100 % one common line runs to zero thrust (±1.5 points). '
      + 'The ratio of thrust to the curve’s zero-speed value scales the optional bollard pull.',
    references: [
      `${ROM} (ahead thrust against tug speed, 2000 CV tug)`,
      'ROM 3.1-99 5.4.4 (p. 159) refers to these curves for the pull at speeds other than zero',
      'ROM 3.1-99 is free from Puertos del Estado (puertos.es); values and figure locators only',
    ],
    citations: [{
      code_id: 'ROM 3.1-99', publisher: 'Puertos del Estado', revision: '1999 (Spanish edition)', section: 'Figure 5.05',
      note: 'Values read from the figure, as ported by digitalmodel tug.rom31_speed_thrust (#8007, #8036).',
    }],
    assumptions: [
      `Propulsion system: ${LEGEND[a.propeller]} (${a.propeller}).`,
      `Tug speed ${x} % of the figure 100 % speed.`,
      bp === null ? 'No bollard pull given: the thrust in t is not computed.'
        : `Bollard pull ${bp} t at zero speed, scaled by the curve fraction of its own zero-speed value.`,
    ],
    validity_range: [
      'Figure 5.05 covers a 2000 CV tug only.',
      'Speed 0 to 100 % of the figure reference speed; single-curve values from 0 to 55 % and from 90 % to 100 % only.',
      'Ahead thrust only.',
    ],
    warnings,
  };
}

// A fixed-pitch tug of 30 t bollard pull at a quarter of the figure 100 % speed.
const EXAMPLE = { propeller: 'fixed_pitch', speed_fraction: 0.25, bollard_pull_t: 30 };

module.exports = {
  name: 'tug_rom31_speed_thrust',
  listTitle: 'ROM tug thrust',
  title: 'Tug ahead thrust against speed (ROM 3.1-99)',
  description: 'Ahead thrust of a tug against its speed by ROM 3.1-99 Figure 5.05, six propulsion systems, with the band where curves are not resolved.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.tug.rom31_speed_thrust.ahead_thrust_at_speed'],
  source: 'mcp-server/tools/tug-rom31-speed-thrust.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The ROM 3.1-99 Figure 5.05 (p. 154) station readings of the golden review basis, interpolated by hand in '
        + 'the tool test, worked again in this batch for the tool example: fixed pitch at 25 % speed reads 92.1 % against '
        + '99.7 % at zero speed, 92.1 / 99.7 = 0.92377, x 30 t = 27.713 t, the tool value. The comparator is a digitisation '
        + 'of a printed figure (reading uncertainty +/-1.0 point on the separate curves), not a worked example.',
    },
    known_limits: [
      'Read from a figure drawn for a 2000 CV tug; tugs of other power are not covered, and the scaling of the curve to them is not established.',
      'Digitised curve points carry a reading uncertainty of about 1 point of thrust; from 55 % to 90 % speed only the band of all lines is given, not one value.',
      'Figure 5.05 does not specify the reference speed for 100 %. Equating it with the tug’s full speed is an assumption.',
      'Ahead thrust only: push in push mode and thrust in other directions are not covered.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'tug ahead thrust against speed by ROM 3.1', intro: 'get the ROM 3.1 ahead thrust of a tug at a speed' },
    page: {
      summary: 'Ahead thrust of a tug at a speed, as a percent of the figure 100 % mark and as a fraction of its own '
        + 'bollard pull, by ROM 3.1-99 Figure 5.05 for six propulsion systems.',
      basis: 'ROM 3.1-99 Figure 5.05, as ported by digitalmodel',
      example: 'A fixed-pitch tug with 30 t of bollard pull runs at 25% of Figure 5.05’s reference speed. What ahead thrust does ROM 3.1 give?',
    },
  },
};
