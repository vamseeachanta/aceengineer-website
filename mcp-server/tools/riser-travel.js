'use strict';

// Port of digitalmodel.drilling_riser.heave_response.riser_travel (PRO-137, digitalmodel #5476).
const { RefusedInput } = require('./common');
const { exceeds } = require('../limits');

const NEUTRAL_BASES = ['tensioned', 'untensioned'];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'length_m', 'tension_kn', 'weight_kn_m', 'ea_kn',
    'offset_mean_m', 'offset_dyn_m', 'heave_m', 'tide_m',
    'draft_m', 'up_stroke_m', 'down_stroke_m', 'neutral',
  ],
  properties: {
    length_m: { type: 'number', minimum: 1, maximum: 5000, description: '[m]' },
    tension_kn: { type: 'number', minimum: 1, maximum: 50000, description: 'Top [kN]' },
    weight_kn_m: { type: 'number', minimum: 0, maximum: 50, description: 'Wet [kN/m]' },
    ea_kn: { type: 'number', minimum: 1, maximum: 5e7, description: 'EA [kN]' },
    offset_mean_m: { type: 'number', minimum: 0, maximum: 500, description: '[m]' },
    offset_dyn_m: { type: 'number', minimum: 0, maximum: 500, description: '[m]' },
    heave_m: { type: 'number', minimum: 0, maximum: 30, description: '[m]' },
    tide_m: { type: 'number', minimum: 0, maximum: 10, description: '[m]' },
    draft_m: { type: 'number', minimum: 0, maximum: 30, description: '[m]' },
    up_stroke_m: { type: 'number', minimum: 0, maximum: 50, description: '[m]' },
    down_stroke_m: { type: 'number', minimum: 0, maximum: 50, description: '[m]' },
    neutral: { type: 'string', enum: NEUTRAL_BASES, description: 'Mid-stroke' },
  },
};

const unitChecks = [
  {
    field: 'ea_kn', unit: 'kN', low: 100000, high: 50000000,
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
  const weightKn = args.weight_kn_m * args.length_m;
  if (args.tension_kn - weightKn <= 0) {
    return 'tension_kn must exceed the riser weight in water, weight_kn_m × length_m, so that the bottom tension is positive';
  }
  if (args.offset_mean_m + args.offset_dyn_m >= args.length_m) {
    return 'offset_mean_m + offset_dyn_m must be less than length_m';
  }
  return null;
}

// L - sqrt(L^2 - X^2), written as X^2 / (L + sqrt(L^2 - X^2)) as in digitalmodel.
const setDown = (length, offset) => offset * offset / (length + Math.sqrt(length * length - offset * offset));

function compute(args) {
  const L = args.length_m;
  const T = args.tension_kn * 1000;
  const w = args.weight_kn_m * 1000;
  const EA = args.ea_kn * 1000;
  const steady = args.offset_mean_m;
  const peak = steady + args.offset_dyn_m;
  const { heave_m: heave, tide_m: tide, draft_m: draft } = args;
  const setDownSteady = setDown(L, steady);
  const setDownTotal = setDown(L, peak);
  const stretch = (T * L - w * L * L / 2) / EA;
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
  if (exceeds(up, args.up_stroke_m)) failures.push(`travel past the up stop by ${(-upMargin).toFixed(3)} m`);
  if (exceeds(down, args.down_stroke_m)) failures.push(`travel past the down stop by ${(-downMargin).toFixed(3)} m`);
  result.pass_fail = failures.length ? 'FAIL' : 'PASS';
  // The words carry no PASS, so a passing verdict withheld for a unit check (CHECK_UNITS) is not
  // contradicted here; a FAIL is never withheld (#452 review).
  result.summary = failures.length
    ? `FAIL: ${failures.join('; ')}`
    : `margin ${upMargin.toFixed(3)} m to the up stop and ${downMargin.toFixed(3)} m to the down stop`;
  return {
    result,
    method: 'Down-travel = set-down(X_steady + X_dynamic) + heave + tide + draft change, with set-down(X) = L − √(L² − X²) '
      + 'for a straight riser of fixed length. Up-travel = heave + tide + draft change, plus the static stretch '
      + '(T_top L − w L²/2) / EA when the neutral position is untensioned. Margin = available travel − demand; a negative margin is a FAIL.',
    references: ['First principles (Pythagoras for set-down, Hooke\'s law for stretch), as implemented by digitalmodel riser_travel'],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: 'main',
      section: 'drilling_riser.heave_response.riser_travel',
      note: 'Travel budget at the tensioner for feasibility screening. No riser code acceptance is evaluated.',
    }],
    assumptions: [
      'Steady and dynamic offsets add to one peak offset before set-down, because set-down is not linear in offset.',
      'Heave, tide and draft change are amplitudes applied in both directions, and all parts add arithmetically: their peaks are taken to coincide, an upper bound and not a time history.',
      'The tensioner tension is constant, so the stretch does not change with offset or heave.',
    ],
    validity_range: [
      'Straight riser with linear elasticity; no riser bending, tensioner stiffness or time phasing.',
      'Screening only. It approves no design.',
    ],
    warnings: [],
  };
}

module.exports = {
  name: 'riser_travel',
  title: 'Riser travel at the tensioner',
  description: 'Riser travel at the tensioner: set-down, heave, tide, draft, stretch; margin to each stop.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'pass_fail', pass: 'PASS' }],
  portedFrom: ['digitalmodel.drilling_riser.heave_response.riser_travel'],
  source: 'mcp-server/tools/riser-travel.js',
  links: {},
  example: {
    length_m: 1828.8, tension_kn: 4000, weight_kn_m: 1.5, ea_kn: 8000000,
    offset_mean_m: 54.864, offset_dyn_m: 36.576, heave_m: 1.5, tide_m: 0.5,
    draft_m: 1.0, up_stroke_m: 7.5, down_stroke_m: 7.5, neutral: 'tensioned',
  },
  catalog: {
    label: { text: 'riser travel', intro: 'check riser travel at the tensioner' },
    page: {
      summary: 'Travel of a top-tensioned riser at the tensioner: set-down from platform offset, heave, tide, draft change '
        + 'and static stretch, added up and down, with the margin to each stop. A negative margin reads FAIL.',
      basis: 'First principles as implemented by digitalmodel riser_travel',
      example: 'Invented case: a 1828.8 m riser at 4000 kN top tension, 1.5 kN/m in water, EA 8,000,000 kN, offsets 54.864 m '
        + 'steady and 36.576 m dynamic, heave 1.5 m, tide 0.5 m, draft change 1.0 m, 7.5 m travel each way, tensioned at neutral. '
        + 'What is the margin to each stop?',
    },
  },
};
