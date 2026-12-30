'use strict';

// Port of digitalmodel.marine_ops.installation.operability.weather_window_operability.
const { RefusedInput, digitalmodelExample } = require('./common');
const { atMost, exceeds } = require('../limits');

const binCount = { minItems: 1, maxItems: 100 };
const bins = { type: 'array', ...binCount };
const period = { type: 'number', exclusiveMinimum: 0, maximum: 60 };
const limitRange = { minimum: 0, maximum: 100 };
const limit = { type: 'number', ...limitRange };
const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['Hs', 'Tp', 'counts', 'limits'],
  properties: {
    Hs: {
      ...bins, items: { type: 'number', minimum: 0, maximum: 30 },
      title: 'Strictly increasing row centres [m]',
      description: 'Strictly increasing row centres, metres [m]',
    },
    Tp: { ...bins, items: period, title: 'Strictly increasing column centres [s]', description: 'Strictly increasing column centres, seconds [s]' },
    counts: {
      ...bins, items: { ...bins, items: { type: 'number', minimum: 0, maximum: 1e10 } },
      description: 'Counts, h or %, Hs × Tp [dimensionless]',
    },
    limits: {
      type: ['number', 'array', 'object'], ...limitRange, ...binCount, items: limit,
      additionalProperties: false,
      required: ['Tp', 'Hs'],
      properties: {
        Tp: { ...bins, items: period, description: 'Strictly increasing [s]' },
        Hs: { ...bins, items: limit, description: 'Per Tp [m]' },
      },
      title: 'Max Hs fixed, per Tp or curve [m]. Hold curve ends.',
      description: 'Max Hs fixed, per Tp or curve, metres [m]. Hold curve ends.',
    },
  },
};

function increasing(values) {
  return values.every((value, i) => i === 0 || value > values[i - 1]);
}

function crossCheck({ Hs, Tp, counts, limits }) {
  if (!increasing(Hs)) return 'Hs must be strictly increasing';
  if (!increasing(Tp)) return 'Tp must be strictly increasing';
  if (counts.length !== Hs.length || counts.some(row => row.length !== Tp.length)) {
    return 'counts must have one row per Hs and one column per Tp';
  }
  if (Array.isArray(limits) && limits.length !== Tp.length) return 'limits must have one Hs limit per Tp';
  if (limits.Tp && limits.Tp.length !== limits.Hs.length) return 'limits.Tp and limits.Hs must have equal lengths';
  if (limits.Tp && !increasing(limits.Tp)) return 'limits.Tp must be strictly increasing';
  return null;
}

function limitAt(limits, column, tp) {
  if (typeof limits === 'number') return limits;
  if (Array.isArray(limits)) return limits[column];

  // Match numpy.interp at knots and use its slope-first arithmetic between knots.
  const { Tp, Hs } = limits;
  const right = Tp.findIndex(t => t >= tp);
  if (right === -1) return Hs[Hs.length - 1];
  if (right === 0 || Tp[right] === tp) return Hs[right];
  const left = right - 1;
  const slope = (Hs[right] - Hs[left]) / (Tp[right] - Tp[left]);
  return Hs[left] + slope * (tp - Tp[left]);
}

const unitChecks = [
  {
    field: 'limits', unit: 'm', low: 0.1, high: 10,
    value: ({ limits }) => limits.Hs || limits,
    basis: 'operating limits run from one or two decimetres for divers and small craft to several metres for large floating units',
    hint: 'A limit in feet must be multiplied by 0.3048 and in cm divided by 100.',
  },
  {
    field: 'Tp', unit: 's', low: 1, high: 30,
    basis: 'wind waves and swell',
    hint: 'A period in ms must be divided by 1000.',
  },
];

function compute({ Hs, Tp, counts, limits }) {
  if (!Hs.every(Number.isFinite) || !Tp.every(Number.isFinite)) {
    throw new RefusedInput('Hs or Tp falls outside the numeric range of this screen');
  }
  const warnings = [];
  if (limits.Tp && (exceeds(limits.Tp[0], Tp[0]) || exceeds(Tp.at(-1), limits.Tp.at(-1)))) {
    warnings.push('Some Tp bins lie beyond the supplied curve. The nearest endpoint Hs limit applies to those bins.');
  }
  let total = 0;
  let operable = 0;
  for (let j = 0; j < Tp.length; j += 1) {
    const hsLimit = limitAt(limits, j, Tp[j]);
    if (!Number.isFinite(hsLimit)) throw new RefusedInput('Hs limit falls outside the numeric range of this screen');
    for (let i = 0; i < Hs.length; i += 1) {
      total += counts[i][j];
      if (atMost(Hs[i], hsLimit)) operable += counts[i][j];
    }
  }
  let pct = 0;
  if (total === 0) {
    warnings.push('Total occurrence is zero. The reported 0% follows digitalmodel and provides no evidence of workability.');
  } else {
    // Preserve the exact all-operable endpoint even for fractional weights.
    pct = operable === total ? 100 : 100 * operable / total;
  }
  if (![total, operable, pct].every(Number.isFinite)) {
    throw new RefusedInput('Occurrence or operability falls outside the numeric range of this screen');
  }
  return {
    result: { operability_pct: pct },
    method: 'Interpolate the Hs limit linearly at each Tp when a curve is supplied. '
      + 'Sum occurrences where Hs is at or below the limit. '
      + 'Multiply by 100 and divide by total occurrence.',
    references: ['digitalmodel weather_window_operability (weighted occurrence in a wave scatter diagram)'],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: '5b20ebaf1636a11b0093d25e7dba196b20ca1df6',
      section: 'weather_window_operability',
      note: 'The function uses an inclusive Hs limit and weights each bin by its occurrence.',
    }, digitalmodelExample('scatter_workability')],
    assumptions: [
      'Each bin centre represents the entire bin. All counts use the same occurrence basis.',
      'The supplied Hs limits include any operational allowances.',
    ],
    validity_range: [
      'A wave scatter diagram gives no time sequence. This percentage cannot establish a continuous weather window.',
      'Up to 100 bins per axis and 100 points per limit curve. Hs must be 0 to 30 m and Tp must be positive and at most 60 s. '
        + 'Hs limits range from 0 to 100 m and occurrence weights from 0 to 1e10 per bin.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'scatter_workability',
  title: 'Workability from a wave scatter diagram',
  description: 'Occurrence-weighted percentage of wave scatter diagram with Hs ≤ limit per Tp. Use weather_window for durations.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.marine_ops.installation.operability.weather_window_operability'],
  source: 'mcp-server/tools/scatter-workability.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The first golden reference case, worked again in this batch: Hs rows 1 and 2 m, Tp columns 6, 8 and 10 s, limits 1, 2 and 1.5 m; '
        + 'the bins at or under their column limit hold 12 + 3 + 5 + 7 = 27 of 30 counts, 27 / 30 = 90.0 %, the tool value. The other golden '
        + 'values are digitalmodel marine_ops.installation.operability.weather_window_operability (review basis of the golden case). '
        + 'No published worked example is pinned.',
    },
    known_limits: [
      'A scatter diagram has no time sequence: the percentage is not a weather window and gives no duration or waiting time.',
      'Each bin is judged at its centre, and a bin equal to its limit counts as workable, so coarse bins can raise or lower the result.',
      'Hs against a Tp-dependent limit only: wind, current, direction and season are not checked unless the counts and limits given carry them.',
    ],
  },
  example: { Hs: [1, 2], Tp: [6, 8, 10], counts: [[12, 3, 5], [1, 7, 2]], limits: [1, 2, 1.5] },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 9,
    label: {
      rank: 3,
      text: 'wave scatter',
      intro: 'estimate workability from a wave scatter diagram',
    },
    page: {
      rank: 13,
      summary:
        'Percentage of occurrences where significant wave height (Hs) is at or below the limit for the '
        + 'peak period (Tp). Supply a table of counts with Hs rows and Tp columns. Use a single Hs '
        + 'limit, one per column or a curve. A scatter diagram cannot show how long conditions persist.',
      basis: 'Weighted occurrence in the supplied wave scatter diagram',
      example:
        'What percentage of sea states are operable? For Tp columns of 6, 8 and 10 s, the counts are '
        + '12, 3 and 5 at Hs = 1 m and 1, 7 and 2 at Hs = 2 m. Use Hs limits of 1, 2 and 1.5 m in that '
        + 'order.',
    },
  },
};
