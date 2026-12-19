'use strict';

// Weather-window persistence for a marine operation.
// Port of digitalmodel.weather_window.workflow.assess_weather_window and
// digitalmodel.orcaflex.weather_window.analyse_persistence.

const { pyRound, percentile } = require('../numeric');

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
      description: 'Operational Hs limit, after any forecast-uncertainty factor [m]',
    },
    required_duration_hours: { type: 'number', exclusiveMinimum: 0, maximum: 2000, description: 'Continuous time the operation needs [h]' },
    required_workability_pct: { type: ['number', 'null'], minimum: 0, maximum: 100, description: 'Optional workability target [%]' },
  },
};

function crossCheck(args) {
  if (args.hs_series_m.length * args.time_step_hours < args.required_duration_hours) {
    return 'the series is shorter than required_duration_hours, so it cannot show whether a window exists';
  }
  return null;
}

/** Lengths in hours of each unbroken run with Hs at or below the limit. */
function windowLengths(series, limit, step) {
  const windows = [];
  let run = 0;
  for (const hs of series) {
    if (hs <= limit) run += 1;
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
  const sum = windows.reduce((s, w) => s + w, 0);
  return {
    mean: pyRound(sum / windows.length, 1),
    p10: pyRound(percentile(windows, 10), 1),
    p90: pyRound(percentile(windows, 90), 1),
    max: pyRound(Math.max(...windows), 1),
    count: windows.length,
    windows,
  };
}

function compute(args) {
  const series = args.hs_series_m;
  const step = args.time_step_hours;
  const required = args.required_duration_hours;
  const target = args.required_workability_pct ?? null;
  const p = persistence(series, args.hs_limit_m, step);
  const viable = p.windows.filter(w => w >= required);
  const recordHours = series.length * step;
  // Workability: share of record time with Hs at or below the limit, as
  // digitalmodel.weather_window.workflow.assess_weather_window. Window
  // length is checked separately (operation_fits_a_window).
  const calmHours = p.windows.reduce((sum, hours) => sum + hours, 0);
  const workability = (100 * calmHours) / recordHours;
  const hasWindow = viable.length > 0;
  const workabilityOk = target === null || workability >= target;
  return {
    result: {
      pass_fail: hasWindow && workabilityOk ? 'PASS' : 'FAIL',
      operation_fits_a_window: hasWindow,
      workability_pct: workability,
      record_hours: recordHours,
      number_of_windows: p.count,
      number_of_windows_long_enough: viable.length,
      longest_window_hours: p.max,
      mean_window_hours: p.mean,
      p10_window_hours: p.p10,
      p90_window_hours: p.p90,
    },
    method: 'A window is an unbroken run with Hs at or below the limit. Workability is the percentage '
      + 'of record hours with Hs at or below the limit, whatever the window length. PASS '
      + 'needs one window at least as long as the operation and, when given, the workability target.',
    references: [
      'DNVGL-ST-N001 (June 2016), Marine operations and marine warranty, Sec. 2.6.7.1 (usual duration limits)',
    ],
    citations: [{
      code_id: 'dnvgl-st-n001', publisher: 'DNV GL (now DNV)', revision: '2016-06', section: '2.6.7.1',
      wiki_path: 'wikis/engineering-standards/wiki/standards/dnvgl-st-n001.md', source_sibling: 'generic',
      note: 'Usual duration limits for weather-restricted operations. Workability as the percentage of hours with Hs at or below the limit is a screening metric.',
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
    warnings: required >= 72 ? [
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
    + 'at a constant time step. Returns window statistics, workability (percentage of record hours with Hs at or below the limit), '
    + 'and PASS or FAIL against the duration and optional workability target. No forecast-uncertainty factor or '
    + 'contingency is added. Do not shorten, resample or fill in a longer series to make it fit. Show the '
    + 'notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: [
    'digitalmodel.weather_window.workflow.assess_weather_window',
    'digitalmodel.orcaflex.weather_window.analyse_persistence',
  ],
  source: 'mcp-server/tools/weather-window.js',
  links: {},
  example: {
    hs_series_m: [1.0, 1.0, 2.5, 1.0, 1.5, 1.0, 1.0, 3.0],
    time_step_hours: 3,
    hs_limit_m: 1.5,
    required_duration_hours: 12,
  },
};
