'use strict';

// Port of digitalmodel.drilling_riser.heave_response.riser_travel (PRO-137, digitalmodel #5476).
const { RefusedInput } = require('./common');
const { exceeds } = require('../limits');

const NEUTRAL_BASES = ['tensioned', 'untensioned'];
const LIMITS = [
  'The peaks of offset, heave, tide and draft change coincide. This can overstate travel when they occur at different times.',
  'A straight, linearly elastic riser carries constant top tension. The screen omits bending, tensioner stiffness and dynamic response.',
  'The stops are supplied by the caller. This screen approves no design.',
];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'length_m', 'tension_kn', 'weight_kn_m', 'riser_ea_kn',
    'offset_mean_m', 'offset_dyn_m', 'heave_m', 'tide_m',
    'draft_change_m', 'up_stroke_m', 'down_stroke_m', 'neutral',
  ],
  properties: {
    length_m: { type: 'number', minimum: 1, maximum: 5000, description: '[m]' },
    tension_kn: { type: 'number', minimum: 1, maximum: 50000, description: 'Top [kN]' },
    weight_kn_m: { type: 'number', minimum: 0, maximum: 50, description: 'Wet [kN/m]' },
    riser_ea_kn: { type: 'number', minimum: 1, maximum: 5e7, description: 'EA [kN]' },
    offset_mean_m: { type: 'number', minimum: 0, maximum: 500, description: '[m]' },
    offset_dyn_m: { type: 'number', minimum: 0, maximum: 500, description: '[m]' },
    heave_m: { type: 'number', minimum: 0, maximum: 30, description: 'Amplitude [m]' },
    tide_m: { type: 'number', minimum: 0, maximum: 10, description: 'Amplitude [m]' },
    draft_change_m: { type: 'number', minimum: 0, maximum: 30, description: 'Amplitude [m]' },
    up_stroke_m: { type: 'number', minimum: 0, maximum: 50, description: '[m]' },
    down_stroke_m: { type: 'number', minimum: 0, maximum: 50, description: '[m]' },
    neutral: { type: 'string', enum: NEUTRAL_BASES, description: 'Mid-stroke' },
  },
};

const unitChecks = [
  {
    field: 'riser_ea_kn', unit: 'kN', low: 100000, high: 50000000,
    basis: 'steel risers from 6 to 21 in run from about 1,000,000 to 20,000,000 kN',
    hint: 'An EA in MN must be multiplied by 1000.',
  },
  {
    field: 'tension_kn', unit: 'kN', low: 50, high: 30000,
    basis: 'top tensions of production and drilling risers run from a few hundred to about 30,000 kN',
    hint: 'A tension in tonnes-force must be multiplied by 9.81, and in MN by 1000.',
  },
];

function crossCheck(args) {
  // Check in the same units as the engine so a zero bottom tension cannot slip through conversion.
  if (args.tension_kn * 1000 <= args.weight_kn_m * 1000 * args.length_m) {
    return 'tension_kn must exceed the riser weight in water, weight_kn_m × length_m, so that the bottom tension is positive';
  }
  if (args.offset_mean_m + args.offset_dyn_m >= args.length_m) {
    return 'offset_mean_m + offset_dyn_m must be less than length_m';
  }
  return null;
}

// Rationalise the drop for small offsets and factor the height near full offset.
function setDown(length, offset) {
  const ratio = offset / length;
  const heightRatio = Math.sqrt((length - offset) / length * (1 + ratio));
  return offset * ratio / (1 + heightRatio);
}

// Match Python's fixed-point rounding. Keep enough digits to distinguish an exact tie
// from a binary value just above or below half a millimetre.
const metres = new Intl.NumberFormat('en', {
  useGrouping: false, minimumFractionDigits: 3, maximumFractionDigits: 3, roundingMode: 'halfEven',
});

function travelText(distance) {
  if (distance <= 0) return '0.000';
  if (distance >= 0.0005) return metres.format(distance.toPrecision(21));
  // digitalmodel shows three significant digits when millimetre rounding would hide an overrun.
  const rounded = Number(distance.toPrecision(3));
  return rounded < 0.0001 ? rounded.toExponential().replace(/e-(\d)$/, 'e-0$1') : String(rounded);
}

function compute(args) {
  const L = args.length_m;
  const T = args.tension_kn * 1000;
  const w = args.weight_kn_m * 1000;
  const EA = args.riser_ea_kn * 1000;
  const steady = args.offset_mean_m;
  const peak = steady + args.offset_dyn_m;
  const { heave_m: heave, tide_m: tide, draft_change_m: draft } = args;
  const setDownSteady = setDown(L, steady);
  const setDownTotal = setDown(L, peak);
  const stretch = (T - w * L / 2) / EA * L;
  const stretchUp = args.neutral === 'untensioned' ? stretch : 0;
  const down = setDownTotal + heave + tide + draft;
  const up = heave + tide + draft + stretchUp;
  const upMargin = args.up_stroke_m - up;
  const downMargin = args.down_stroke_m - down;
  const result = {
    set_down_steady_m: setDownSteady,
    set_down_total_m: setDownTotal,
    stretch_m: stretch,
    stretch_in_up_travel_m: stretchUp,
    bottom_tension_kn: (T - w * L) / 1000,
    down_set_down_m: setDownTotal,
    down_heave_m: heave,
    down_tide_m: tide,
    down_draft_m: draft,
    up_heave_m: heave,
    up_tide_m: tide,
    up_draft_m: draft,
    up_stretch_m: stretchUp,
    down_travel_m: down,
    up_travel_m: up,
    up_margin_m: upMargin,
    down_margin_m: downMargin,
  };
  if (!Object.values(result).every(Number.isFinite)) {
    throw new RefusedInput('The travel falls outside the numeric range of this screen');
  }
  const failures = [];
  if (exceeds(up, args.up_stroke_m)) failures.push(`travel past the up stop by ${travelText(-upMargin)} m`);
  if (exceeds(down, args.down_stroke_m)) failures.push(`travel past the down stop by ${travelText(-downMargin)} m`);
  result.pass_fail = failures.length ? 'FAIL' : 'PASS';
  // The words carry no PASS, so a passing verdict withheld for a unit check (CHECK_UNITS) is not
  // contradicted here; a FAIL is never withheld (#452 review).
  result.summary = failures.length
    ? `FAIL: ${failures.join('; ')}`
    : `margin ${travelText(upMargin)} m to the up stop and ${travelText(downMargin)} m to the down stop`;
  return {
    result,
    method: 'Down-travel = set-down(X_steady + X_dynamic) + heave + tide + draft change, with set-down(X) = L − √(L² − X²) '
      + 'for a straight riser of fixed length. Up-travel = heave + tide + draft change, plus the static stretch '
      + '(T_top L − w L²/2) / EA when the riser is untensioned at mid-stroke. Bottom tension = T_top − w L. '
      + 'Use m for all distances, kN for top tension and EA, and kN/m for weight in water. '
      + 'Margin = available stroke − demand. Travel beyond either stop by more than the relative tolerance fails.',
    references: ['First principles (Pythagoras for set-down, Hooke\'s law for stretch), as implemented by digitalmodel riser_travel'],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: 'f081f7c5e3791a883e7a6d2b2b0fbea4fa46bb09',
      section: 'drilling_riser.heave_response.riser_travel',
      note: 'Travel budget at the tensioner for feasibility screening. No riser code acceptance is evaluated.',
    }],
    assumptions: [
      'Steady and dynamic offsets add to one peak offset before set-down, because set-down is not linear in offset.',
      'Travel is relative to the deck. Heave, tide and draft change are amplitudes added in both directions.',
      'At tensioned mid-stroke the static stretch has already occurred. Only an untensioned reference adds stretch to up-travel.',
    ],
    validity_range: [
      'The combined offset must be less than the riser length and the bottom tension must be positive.',
      ...LIMITS,
    ],
    warnings: [],
  };
}

module.exports = {
  name: 'riser_travel',
  title: 'Riser travel at the tensioner',
  description: 'Tensioner stroke for a straight riser. Combine set-down, heave, tide, draft change and stretch to find travel and margin to each stop.',
  listDescription: 'Straight riser. Set-down, stretch, travel and margin to each stop.',
  inputSchema,
  aliases: { ea_kn: 'riser_ea_kn', draft_m: 'draft_change_m' },
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'pass_fail', pass: 'PASS' }],
  portedFrom: ['digitalmodel.drilling_riser.heave_response.riser_travel'],
  source: 'mcp-server/tools/riser-travel.js',
  links: {},
  example: {
    length_m: 1828.8, tension_kn: 4000, weight_kn_m: 1.5, riser_ea_kn: 8000000,
    offset_mean_m: 54.864, offset_dyn_m: 36.576, heave_m: 1.5, tide_m: 0.5,
    draft_change_m: 1.0, up_stroke_m: 7.5, down_stroke_m: 7.5, neutral: 'tensioned',
  },
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Two invented cases from digitalmodel test_riser_travel_5466.py, checked by triangle height and mean end tension. '
        + 'At 1,828.8 m the margins are 4.500 m up and 2.213 m down. At 3,048 m they are 2.704 m up and −0.312 m down.',
    },
    known_limits: LIMITS,
  },
  catalog: {
    label: { text: 'riser travel at the tensioner', intro: 'check riser travel at the tensioner' },
    page: {
      summary: 'Check the available stroke in each direction against the travel of a straight riser. The calculation combines '
        + 'set-down from platform offset, heave, tide, draft change and static stretch, assuming coincident peaks.',
      basis: 'First principles as implemented by digitalmodel riser_travel',
      example: 'Invented case: a 1828.8 m riser at 4000 kN top tension, 1.5 kN/m in water, EA 8,000,000 kN, offsets 54.864 m '
        + 'steady and 36.576 m dynamic, heave 1.5 m, tide 0.5 m, draft change 1.0 m, 7.5 m travel each way, tensioned at neutral. '
        + 'What is the margin to each stop?',
    },
  },
};
