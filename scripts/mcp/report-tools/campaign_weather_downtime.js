'use strict';

// Report entries for campaign_weather_downtime (format in README.md).
module.exports = {
  labels: {
    first_hour_utc: ['Hour of the first value (UTC)'],
    tp_s: ['Hourly peak period', 'Tp(t)', 's'],
    current_m_s: ['Hourly current speed', 'Uc(t)', 'm/s'],
    activities: ['Activities in order'],
    'campaign_weather_downtime.name': ['Activity'],
    hours: ['Working time', 't_w', 'h'],
    interruptible: ['Interruptible'],
    tp_limit_s: ['Peak period limit', 'Tp_lim', 's'],
    wind_limit_m_s: ['Wind speed limit', 'U_lim', 'm/s'],
    current_limit_m_s: ['Current speed limit', 'Uc_lim', 'm/s'],
    p80_wait_limit_days: ['P80 wait limit', 'W80_lim', 'd'],
    day_rate: ['Day rate supplied', 'c_d', 'currency/d'],
    best_months: ['Start months with the lowest P80 wait'],
    best_dates: ['Start dates with the lowest P80 wait'],
    dates_under_limit: ['Start dates with P80 wait under the limit'],
    all_starts: ['All starts'],
    by_month: ['By start month'],
    wait_hours_by_activity: ['Waiting hours by activity'],
    wait_hours_by_limit: ['Waiting hours by limit'],
    attribution: ['Attribution rule'],
    attempted: ['Starts replayed', 'n_s', '—'],
    completed: ['Starts finished in the record', 'n_f', '—'],
    censored: ['Starts cut off by the record end', 'n_c', '—'],
    attempted_years: ['Start years replayed', 'n_y', '—'],
    completed_years: ['Start years with a finished start', 'n_yf', '—'],
    wait_days: ['Waiting time on weather', 'W', 'd'],
    length_days: ['Campaign length', 'L', 'd'],
    cost: ['Campaign cost at the day rate', 'C', 'currency'],
    'campaign_weather_downtime.mean': ['Mean'],
    p80: ['P80'],
    month: ['Start month', 'm', '—'],
    activity: ['Activity'],
    wait_hours: ['Waiting hours', 'W_h', 'h'],
    'campaign_weather_downtime.limit': ['Limit that blocked work'],
  },
  plot: () => ({
    checked: i => `Waiting on weather for ${i.activities.length} activit${i.activities.length === 1 ? 'y' : 'ies'} `
      + `replayed through ${i.hs_m.length} hourly values from each UTC midnight`,
    still: 'whether the record represents the site and the long term, the operating limits themselves, and forecast uncertainty',
    limit: { none: 'The limits are the user\'s operating limits; the tool reports waiting time, not a verdict.' },
    sweep: { none: 'A sweep of one input does not apply to a whole weather record.' },
  }),
  answer: (i, r, n) => (r.all_starts.completed
    ? `From ${r.all_starts.completed} finished starts, the mean wait is ${n(r.all_starts.wait_days.mean)} days and the `
      + `P80 wait ${n(r.all_starts.wait_days.p80)} days; ${r.all_starts.censored} starts did not finish in the record.`
    : `No start finished before the record ends (${r.all_starts.censored} censored).`),
};
