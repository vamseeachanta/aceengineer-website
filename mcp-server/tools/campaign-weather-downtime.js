'use strict';

// Waiting on weather for a sequence of marine activities, replayed through an hourly record from every UTC
// midnight. Port of digitalmodel.marine_ops.installation.weather_downtime.HourlyCampaign (constructor, simulate,
// analyze without its year-resampled 95 % ranges, and _attribution) and _summary. The record is one array per
// channel from first_hour_utc; null is a missing reading, as NaN in the engine.
const { RefusedInput } = require('./common');
const { percentile } = require('../numeric');

const MAX_HOURS = 26352; // three years, one of them a leap year
const MAX_ACTIVITIES = 20;
const FIFTHS_PER_DAY = 5 * 24;
const CAUSE_BITS = { hs: 1, tp: 2, wind: 4, current: 8, missing: 16 };
const CHANNELS = [
  ['hs', 'hs_limit_m', 'hs_m'],
  ['tp', 'tp_limit_s', 'tp_s'],
  ['wind', 'wind_limit_m_s', 'wind_m_s'],
  ['current', 'current_limit_m_s', 'current_m_s'],
];

// Identical item schemas are shared on the wire (server.js discoverySchema).
const series = unit => ({
  type: 'array',
  minItems: 1,
  maxItems: MAX_HOURS,
  items: { type: ['number', 'null'], minimum: 0, maximum: 100 },
  description: `[${unit}]`,
});
const limit = (max, unit) => ({ type: 'number', exclusiveMinimum: 0, maximum: max, description: `[${unit}]` });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['first_hour_utc', 'hs_m', 'activities'],
  properties: {
    first_hour_utc: {
      type: 'string',
      pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}(:00(:00)?)?Z$',
      description: 'e.g. 2020-01-01T00:00Z',
    },
    hs_m: { ...series('m'), description: 'Hourly, null if missing [m]' },
    tp_s: series('s'),
    wind_m_s: series('m/s'),
    current_m_s: series('m/s'),
    activities: {
      type: 'array',
      minItems: 1,
      maxItems: MAX_ACTIVITIES,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'hours', 'hs_limit_m'],
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 60 },
          hours: { type: 'integer', minimum: 1, maximum: 8760, description: '[h]' },
          hs_limit_m: limit(30, 'm'),
          interruptible: { type: 'boolean' },
          tp_limit_s: limit(40, 's'),
          wind_limit_m_s: limit(100, 'm/s'),
          current_limit_m_s: limit(10, 'm/s'),
        },
      },
    },
    p80_wait_limit_days: { type: ['number', 'null'], minimum: 0, maximum: 365, description: '[d]' },
    day_rate: { type: ['number', 'null'], minimum: 0, maximum: 1e9, description: 'Per day [currency]' },
  },
};

function firstHourMs(text) {
  const ms = Date.parse(text.length === 14 ? `${text.slice(0, 13)}:00Z` : text);
  return Number.isFinite(ms) ? ms : null;
}

function crossCheck(args) {
  if (firstHourMs(args.first_hour_utc) === null) return 'first_hour_utc is not a valid UTC hour';
  const n = args.hs_m.length;
  for (const [, field, key] of CHANNELS) {
    if (args[key] != null && args[key].length !== n) return `${key} must have one value per hour of hs_m (${n})`;
    if (key !== 'hs_m' && args[key] == null && args.activities.some(a => a[field] != null)) {
      return `provide an hourly ${key} series for the specified limit ${field}`;
    }
  }
  const names = args.activities.map(a => a.name);
  if (names.some(name => !name.trim())) return 'activity name is required';
  if (new Set(names).size !== names.length) return 'activities must have distinct names';
  return null;
}

/** numpy.searchsorted(sorted, value, side='left'). */
function searchLeft(sorted, value) {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** HourlyCampaign.__init__: failure bits per hour and eligible hours or window starts per activity. */
function buildSteps(args) {
  const n = args.hs_m.length;
  const readings = CHANNELS
    .filter(([, field, key]) => args[key] != null || args.activities.some(a => a[field] != null))
    .map(([cause, field, key]) => [field, CAUSE_BITS[cause], args[key]]);
  return args.activities.map(input => {
    const activity = { ...input, interruptible: input.interruptible === true };
    const failures = new Uint8Array(n);
    for (const [field, bit, values] of readings) {
      const lim = activity[field];
      if (lim == null) continue;
      for (let i = 0; i < n; i += 1) {
        if (values[i] === null) failures[i] |= CAUSE_BITS.missing;
        else if (values[i] >= lim) failures[i] |= bit;
      }
    }
    const eligible = [];
    if (activity.interruptible) {
      for (let i = 0; i < n; i += 1) if (!failures[i]) eligible.push(i);
    } else {
      // A window is eligible if the prefix count of bad hours is unchanged.
      const bad = new Int32Array(n + 1);
      for (let i = 0; i < n; i += 1) bad[i + 1] = bad[i] + (failures[i] ? 1 : 0);
      for (let i = 0; i + activity.hours <= n; i += 1) if (bad[i + activity.hours] === bad[i]) eligible.push(i);
    }
    return { activity, eligible, failures };
  });
}

/** HourlyCampaign.simulate: waits per activity, or null when the record ends first. */
function simulate(steps, start) {
  let cursor = start;
  const wait = [];
  for (const { activity, eligible } of steps) {
    const first = searchLeft(eligible, cursor);
    let end;
    if (activity.interruptible) {
      const last = first + activity.hours - 1;
      if (last >= eligible.length) return null;
      end = eligible[last] + 1;
    } else {
      if (first >= eligible.length) return null;
      end = eligible[first] + activity.hours;
    }
    wait.push(end - cursor - activity.hours);
    cursor = end;
  }
  return wait;
}

/** _summary without the bootstrap: the summary, completed P80 and all-attempt P80 in fifths of an hour. */
function summary(waits, years, censoredYears, workHours, dayRate) {
  const hours = [...waits].sort((a, b) => a - b);
  const days = waits.map(h => h / 24);
  const p80Fifths = count => {
    const k = Math.floor((4 * (count - 1)) / 5);
    const r = (4 * (count - 1)) % 5;
    const upper = r ? k + 1 : k;
    if (upper >= hours.length) return null;
    return (5 - r) * hours[k] + r * hours[upper];
  };
  let points = null;
  let score = null;
  let cutoffScore = null;
  if (days.length) {
    score = p80Fifths(hours.length);
    cutoffScore = p80Fifths(years.length + censoredYears.length);
    const mean = days.reduce((s, d) => s + d, 0) / days.length;
    points = [mean, percentile(days, 50), score / FIFTHS_PER_DAY, percentile(days, 90)];
  }
  const distribution = (offset = 0, scale = 1) => {
    const keys = ['mean', 'p50', 'p80', 'p90'];
    const out = {};
    keys.forEach((key, i) => { out[key] = points === null ? null : (points[i] + offset) * scale; });
    return out;
  };
  return {
    summary: {
      attempted: years.length + censoredYears.length,
      completed: days.length,
      censored: censoredYears.length,
      attempted_years: new Set([...years, ...censoredYears]).size,
      completed_years: new Set(years).size,
      wait_days: distribution(),
      length_days: distribution(workHours / 24),
      cost: dayRate == null ? null : distribution(workHours / 24, dayRate),
    },
    score,
    cutoffScore,
  };
}

/** _best: all keys with the lowest integer P80 score, in key order. */
function best(scores) {
  const values = Object.values(scores);
  if (!values.length) return [];
  const lowest = Math.min(...values);
  return Object.keys(scores).filter(key => scores[key] === lowest);
}

const popcount = mask => { let c = 0; for (let m = mask; m; m >>= 1) c += m & 1; return c; };

/** HourlyCampaign._attribution: wait hours by activity and by limit, largest first. */
function attribution(steps, cursors, waits) {
  const totals = {};
  const causes = Object.fromEntries(Object.keys(CAUSE_BITS).map(c => [c, 0]));
  if (!cursors.length) return [[], []];
  let cursor = cursors.slice();
  steps.forEach(({ activity, failures }, a) => {
    const delay = waits.map(w => w[a]);
    totals[activity.name] = delay.reduce((s, d) => s + d, 0);
    const end = cursor.map((c, k) => c + delay[k] + activity.hours);
    const stop = activity.interruptible ? end : cursor.map((c, k) => c + delay[k]);
    const n = failures.length;
    const diff = new Float64Array(Math.max(n + 1, ...end, ...stop) + 1);
    cursor.forEach(c => { diff[c] += 1; });
    stop.forEach(s => { diff[s] -= 1; });
    let masks = failures;
    if (!activity.interruptible) {
      // Every skipped good hour precedes a blocker in the wait.
      masks = new Uint8Array(n);
      let next = 0;
      for (let i = n - 1; i >= 0; i -= 1) {
        if (failures[i]) next = failures[i];
        masks[i] = next;
      }
    }
    const byMask = new Float64Array(32);
    let coverage = 0;
    for (let i = 0; i < n; i += 1) {
      coverage += diff[i];
      byMask[masks[i]] += coverage;
    }
    for (let mask = 1; mask < 32; mask += 1) {
      if (!byMask[mask]) continue;
      for (const [cause, bit] of Object.entries(CAUSE_BITS)) {
        if (mask & bit) causes[cause] += byMask[mask] / popcount(mask);
      }
    }
    cursor = end;
  });
  const ranked = (values, key, value) => Object.entries(values).sort((x, y) => y[1] - x[1])
    .map(([k, v]) => ({ [key]: k, [value]: v }));
  return [ranked(totals, 'activity', 'wait_hours'), ranked(causes, 'limit', 'wait_hours')];
}

const pad = v => String(v).padStart(2, '0');

function compute(args) {
  const t0 = firstHourMs(args.first_hour_utc);
  const n = args.hs_m.length;
  const steps = buildSteps(args);
  const workHours = steps.reduce((s, { activity }) => s + activity.hours, 0);
  const dayRate = args.day_rate ?? null;
  const limitDays = args.p80_wait_limit_days ?? null;

  const starts = [];
  for (let i = 0; i < n; i += 1) {
    const d = new Date(t0 + i * 3600e3);
    if (d.getUTCHours() === 0) {
      starts.push({ i, year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, date: `${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` });
    }
  }
  if (!starts.length) throw new RefusedInput('hs_m holds no UTC midnight: give a record that includes one');

  const cursors = [];
  const perActivity = [];
  for (const s of starts) {
    const wait = simulate(steps, s.i);
    s.wait = wait === null ? null : wait.reduce((a, b) => a + b, 0);
    if (wait !== null) {
      cursors.push(s.i);
      perActivity.push(wait);
    }
  }

  const summarize = group => summary(
    group.filter(s => s.wait !== null).map(s => s.wait),
    group.filter(s => s.wait !== null).map(s => s.year),
    group.filter(s => s.wait === null).map(s => s.year),
    workHours,
    dayRate,
  );
  const groupBy = key => {
    const groups = new Map();
    for (const s of starts) {
      if (!groups.has(s[key])) groups.set(s[key], []);
      groups.get(s[key]).push(s);
    }
    const keys = [...groups.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const summaries = {};
    const scores = {};
    const cutoffScores = {};
    for (const k of keys) {
      const { summary: s, score, cutoffScore } = summarize(groups.get(k));
      summaries[k] = s;
      if (score !== null) scores[k] = score;
      if (cutoffScore !== null) cutoffScores[k] = cutoffScore;
    }
    return { summaries, scores, cutoffScores };
  };

  const allStarts = summarize(starts).summary;
  const months = groupBy('month');
  const dates = groupBy('date');
  let datesUnderLimit = null;
  if (limitDays !== null) {
    const lim = limitDays * FIFTHS_PER_DAY;
    // math.isclose(score, limit, rel_tol=ulp(1.0)) in the engine.
    const close = (a, b) => Math.abs(a - b) <= Number.EPSILON * Math.max(Math.abs(a), Math.abs(b));
    datesUnderLimit = Object.entries(dates.cutoffScores)
      .filter(([, score]) => score < lim && !close(score, lim))
      .map(([date]) => date);
  }
  const [byActivity, byLimit] = attribution(steps, cursors, perActivity);
  const warnings = [];
  if (allStarts.censored) {
    warnings.push(`${allStarts.censored} of ${allStarts.attempted} starts did not finish before the record ends; `
      + 'statistics and best months use finished starts only and may understate the wait.');
  }
  if (allStarts.completed_years < 10) {
    warnings.push(`The finished starts cover ${allStarts.completed_years} start year(s). `
      + 'Month and date statistics from a few years do not establish long-term weather downtime.');
  }
  return {
    result: {
      record_hours: n,
      best_months: best(months.scores).map(Number),
      best_dates: best(dates.scores),
      p80_wait_limit_days: limitDays,
      dates_under_limit: datesUnderLimit,
      all_starts: allStarts,
      by_month: Object.entries(months.summaries).map(([month, m]) => ({ month: Number(month), ...m })),
      wait_hours_by_activity: byActivity,
      wait_hours_by_limit: byLimit,
      attribution: 'Completed starts only. Split each blocked hour equally among failed limits '
        + 'and one missing-data share if needed. Charge a run too short for continuous '
        + 'work to the failures that end it.',
      day_rate: dayRate,
    },
    method: 'Replays the activities in order from every UTC midnight in the record. A continuous activity needs '
      + 'an unbroken run of its length with every given limit met; an interruptible one uses any workable hour. '
      + 'A limit is met when the reading is strictly below it; a missing reading blocks. Wait = finish - start - '
      + 'work hours. Statistics per start month and date: mean and linear P50, P80, P90 of finished starts. '
      + 'Best months and dates have the lowest P80 wait. A date is under the P80 limit only if its P80 over all '
      + 'starts, with unfinished ones as unbounded waits, is strictly below it.',
    references: [
      'digitalmodel marine_ops.installation.weather_downtime.HourlyCampaign (historical weather replay)',
    ],
    assumptions: [
      'Each value holds for the hour [t, t + 1 h) from first_hour_utc. No weather beyond the last hour is assumed.',
      'Limits are the user\'s operating limits, with any forecast margin already applied.',
      'Every finished start has equal weight; overlapping starts are not independent.',
    ],
    validity_range: [
      `At most ${MAX_HOURS} hourly values and ${MAX_ACTIVITIES} activities.`,
      'A hindcast or record models past weather. It is not a forecast.',
    ],
    warnings,
  };
}

const EXAMPLE = {
  first_hour_utc: '2026-01-01T00:00Z',
  hs_m: Array.from({ length: 48 }, (_, h) => (h === 4 || h === 5 ? 2.5 : 1.0)),
  activities: [{ name: 'lift', hours: 6, hs_limit_m: 2 }],
  day_rate: 1000,
};

module.exports = {
  name: 'campaign_weather_downtime',
  title: 'Campaign waiting on weather from an hourly record',
  description: 'Activities in order through an hourly Hs/Tp/wind/current record from each UTC midnight: '
    + 'wait, length, cost P50-P90 by start month; hours by limit.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.marine_ops.installation.weather_downtime.HourlyCampaign'],
  source: 'mcp-server/tools/campaign-weather-downtime.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand counts of the golden cases: 48 h of Hs 1 m with 2.5 m at '
        + 'hours 4 and 5 and a 6 h job at 2 m waits 6 h from the first midnight and 0 h from the second (P80 0.2 '
        + 'days). The other values are digitalmodel HourlyCampaign.analyze. No published worked example is pinned.',
    },
    known_limits: [
      'The 95 % ranges from resampling whole years are not returned; digitalmodel gives them.',
      'Per-date statistics are not returned; best_dates and dates_under_limit are.',
      'The record is the user\'s: gaps, a short record or a non-representative period bias the result.',
    ],
  },
  catalog: {
    label: { text: 'campaign weather downtime', intro: 'estimate a campaign\'s waiting on weather by start month' },
    page: {
      summary: 'Replays a sequence of activities through an hourly wave (and optional period, wind and current) '
        + 'record from every midnight. Returns waiting time, campaign length and cost as mean, P50, P80 and P90 by '
        + 'start month, the best start months and dates, and the waiting hours by activity and by limit.',
      basis: 'historical weather replay, as implemented by digitalmodel',
      example: 'Using the AceEngineer campaign weather downtime tool, how long does a 6-hour lift with a 2 m Hs '
        + 'limit wait in this hourly record, by start month?',
    },
  },
};
