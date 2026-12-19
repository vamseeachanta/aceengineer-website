'use strict';

// Weather-window persistence for a marine operation.
// Port of digitalmodel.weather_window.workflow.assess_weather_window and
// digitalmodel.orcaflex.weather_window.analyse_persistence.

const { pyRound, percentile } = require('../numeric');
const { atMost, atLeast, below } = require('../limits');
const { otherReading, readAs } = require('../unit-check');

const MAX_HS_POINTS = 300;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['hs_series_m', 'time_step_hours', 'hs_limit_m', 'required_duration_hours'],
  properties: {
    hs_series_m: {
      type: 'array',
      minItems: 2,
      maxItems: MAX_HS_POINTS,
      items: { type: 'number', minimum: 0, maximum: 30 },
      description: `Significant wave height at a constant time step [m], at most ${MAX_HS_POINTS} points`,
    },
    time_step_hours: { type: 'number', minimum: 0.5, maximum: 24, multipleOf: 0.5, description: 'Time step of the series [h]' },
    hs_limit_m: {
      type: 'number', exclusiveMinimum: 0, maximum: 15,
      description: 'Operational Hs limit, after any forecast-uncertainty factor, in metres [m], not feet',
    },
    required_duration_hours: { type: 'number', exclusiveMinimum: 0, maximum: 2000, description: 'Continuous time the operation needs, in hours [h], not days' },
    required_workability_pct: { type: ['number', 'null'], minimum: 0, maximum: 100, description: 'Optional target for workability_pct in percent [%], not a fraction. 80 means 80 percent' },
  },
};

function crossCheck(args) {
  if (below(args.hs_series_m.length * args.time_step_hours, args.required_duration_hours)) {
    return 'the series is shorter than required_duration_hours, so it cannot show whether a window exists';
  }
  return null;
}

// Same text as WORKABILITY_BASIS in digitalmodel.weather_window.workflow.
const WORKABILITY_BASIS = 'workability_pct = 100 x hours in continuous windows at least the required '
  + 'duration / record hours; calm_hours_pct = 100 x hours with Hs at or below '
  + 'the limit / record hours; required_workability_pct is judged on workability_pct';

const sumHours = windows => windows.reduce((sum, hours) => sum + hours, 0);

/** Lengths in hours of each unbroken run with Hs at or below the limit. */
function windowLengths(series, limit, step) {
  const windows = [];
  let run = 0;
  for (const hs of series) {
    if (atMost(hs, limit)) run += 1;
    else {
      if (run > 0) windows.push(run * step);
      run = 0;
    }
  }
  if (run > 0) windows.push(run * step);
  return windows;
}

function persistence(series, limit, step) {
  const windows = windowLengths(series, limit, step);
  if (!windows.length) {
    return { mean: 0, p10: 0, p90: 0, max: 0, count: 0, windows };
  }
  return {
    mean: pyRound(sumHours(windows) / windows.length, 1),
    p10: pyRound(percentile(windows, 10), 1),
    p90: pyRound(percentile(windows, 90), 1),
    max: Math.max(...windows),
    count: windows.length,
    windows,
  };
}

const unitChecks = [
  {
    field: 'hs_limit_m', unit: 'm', low: 0.1, high: 6,
    basis: 'operating limits run from one or two decimetres for divers and small craft to several metres for large floating units',
    hint: 'A limit in feet must be multiplied by 0.3048.',
  },
  {
    field: 'required_duration_hours', unit: 'h', low: 0.16, high: 720,
    basis: 'a short lift or transfer takes 10 minutes, 0.167 h, and 720 h is 30 days',
    hint: 'A duration in days must be multiplied by 24 and in minutes divided by 60.',
  },
  // Half an hour and half a day are both ordinary. Weather-restricted operations are planned for less than 72 h, 3 days.
  otherReading({
    field: 'required_duration_hours', unit: 'h', other: 'days', factor: 24, upTo: 3, compute, verdict: ['pass_fail', 'PASS'],
  }),
  {
    // Every fraction is at most 1, and nobody plans an operation around a target of 1 percent.
    field: 'required_workability_pct', unit: 'percent', ordinary: 'required_workability_pct above 1 percent',
    relation: ({ required_workability_pct: target }) => (
      target > 0 && atMost(target, 1)
        ? `Check the unit of required_workability_pct. It is read in percent, and the value, ${readAs(target, 'percent')}, is at most 1, as every fraction is. `
          + 'The ordinary range is above 1 to 100 percent. A target given as a fraction must be multiplied by 100: 0.8 is 80 percent.'
        : null),
  },
];

function compute(args) {
  const series = args.hs_series_m;
  const step = args.time_step_hours;
  const required = args.required_duration_hours;
  const target = args.required_workability_pct ?? null;
  const p = persistence(series, args.hs_limit_m, step);
  const viable = p.windows.filter(w => atLeast(w, required));
  const recordHours = series.length * step;
  // As digitalmodel.weather_window.workflow.assess_weather_window (#5011):
  // workability counts only hours in windows long enough for the operation;
  // calm hours count every hour with Hs at or below the limit.
  const workability = (100 * sumHours(viable)) / recordHours;
  const calmHoursPct = (100 * sumHours(p.windows)) / recordHours;
  const hasWindow = viable.length > 0;
  const workabilityOk = target === null || atLeast(workability, target);
  return {
    result: {
      pass_fail: hasWindow && workabilityOk ? 'PASS' : 'FAIL',
      operation_fits_a_window: hasWindow,
      workability_pct: workability,
      calm_hours_pct: calmHoursPct,
      workability_basis: WORKABILITY_BASIS,
      record_hours: recordHours,
      number_of_windows: p.count,
      number_of_windows_long_enough: viable.length,
      longest_window_hours: p.max,
      mean_window_hours: p.mean,
      p10_window_hours: p.p10,
      p90_window_hours: p.p90,
    },
    method: 'A window is an unbroken run with Hs at or below the limit. Workability is the percentage '
      + 'of record hours inside windows at least as long as the operation. Calm hours are the percentage of '
      + 'record hours with Hs at or below the limit, whatever the window length. PASS needs one window at '
      + 'least as long as the operation and, when given, workability (not calm hours) at or above the target.',
    references: [
      'DNVGL-ST-N001 (June 2016), Marine operations and marine warranty, Sec. 2.6.7.1 (usual duration limits)',
    ],
    citations: [{
      code_id: 'dnvgl-st-n001', publisher: 'DNV GL (now DNV)', revision: '2016-06', section: '2.6.7.1',
      wiki_path: 'wikis/engineering-standards/wiki/standards/dnvgl-st-n001.md', source_sibling: 'generic',
      note: 'Usual duration limits for weather-restricted operations. Workability as the percentage of hours in windows at least as long as the operation is a screening metric.',
    }],
    assumptions: [
      'Each point holds for one time step.',
      'Windows cut off by the start or end of the series count at the length seen.',
      'No forecast-uncertainty (alpha) factor and no contingency time are added; include them in '
        + 'hs_limit_m and required_duration_hours.',
      'Wind, current, swell period and daylight are not considered.',
    ],
    validity_range: [
      `At most ${MAX_HS_POINTS} points at a constant step of 0.5 to 24 h; longer series are refused.`,
      'The result describes the series given. A few weeks of data do not establish seasonal or long-term '
        + 'workability.',
    ],
    warnings: atLeast(required, 72) ? [
      'Compare planned operation time and reference period separately. The usual DNVGL-ST-N001 '
        + 'weather-restricted limits are planned time below 72 h and reference period below 96 h. '
        + 'A historical Hs window alone does not establish either classification or forecast reliability.',
    ] : [],
  };
}

module.exports = {
  name: 'weather_window',
  title: 'Weather window for a marine operation',
  description:
    'Count the calm windows (unbroken runs with Hs at or below a limit) in a short significant wave height '
    + 'series and check whether a marine operation of a given duration fits one. Takes at most 300 Hs points '
    + 'at a constant time step. Returns window statistics, workability (percentage of record hours inside windows '
    + 'at least as long as the operation), calm hours (percentage of record hours with Hs at or below the limit, any '
    + 'window length), and PASS or FAIL against the duration and optional workability target. No forecast-uncertainty factor or '
    + 'contingency is added. Do not shorten, resample or fill in a longer series to make it fit. '
    + 'Supply the Hs values and the Hs limit in m, and the time step and required duration in hours. Screening result '
    + 'only. '
    + 'Show the '
    + 'notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'pass_fail', pass: 'PASS' }, { field: 'operation_fits_a_window', pass: true }],
  portedFrom: [
    'digitalmodel.weather_window.workflow.assess_weather_window',
    'digitalmodel.orcaflex.weather_window.analyse_persistence',
  ],
  source: 'mcp-server/tools/weather-window.js',
  links: {},
  // Issue #374: no record shows the cited clause checked against an edition.
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  example: {
    hs_series_m: [1.0, 1.0, 2.5, 1.0, 1.5, 1.0, 1.0, 3.0],
    time_step_hours: 3,
    hs_limit_m: 1.5,
    required_duration_hours: 12,
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 2,
    instructions: {
      rank: 2,
      text: 'weather windows',
    },
    label: {
      rank: 2,
      text: 'weather',
      intro: 'find a weather window',
    },
    page: {
      rank: 2,
      summary:
        'Finds continuous windows when significant wave height (Hs) stays at or below your limit. '
        + 'Workability is the percentage of the record inside windows at least as long as your operation. '
        + 'Calm hours are the percentage with Hs at or below the limit, whatever the window length. Supply up to 300 equally spaced Hs '
        + 'values. No forecast-uncertainty (alpha) factor or contingency time is added.',
      basis: 'Wave-height persistence in the supplied record',
      example:
        'Using the AceEngineer weather window tool, does a 12-hour lift fit in this 3-hourly Hs series '
        + 'with a 1.5 m limit: 1.0, 1.0, 2.5, 1.0, 1.5, 1.0, 1.0, 3.0 m?',
    },
  },
};
