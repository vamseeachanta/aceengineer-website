'use strict';

// Property spec for campaign_weather_downtime; the format is in _helpers.js.
const { uniform, close } = require('./_helpers');

module.exports = {
  // Invented records: 2 to 20 days of hourly Hs between 0.2 and 4 m, one continuous activity.
  cases: r => ({
    first_hour_utc: '2026-01-01T00:00Z',
    hs_m: Array.from({ length: 24 * (2 + Math.floor(r() * 19)) }, () => Math.round(uniform(r, 0.2, 4) * 100) / 100),
    activities: [{ name: 'lift', hours: 1 + Math.floor(r() * 24), hs_limit_m: Math.round(uniform(r, 1, 3) * 10) / 10 }],
  }),
  dirs: {},
  paths: [
    // Raising the Hs limit can only open more hours, so no wait grows and no finished start is lost.
    args => ({
      args: { ...args, activities: [{ ...args.activities[0], hs_limit_m: args.activities[0].hs_limit_m + 0.5 }] },
      check: (a, b) => b.all_starts.completed >= a.all_starts.completed
        && (a.all_starts.completed !== b.all_starts.completed || a.all_starts.wait_days.mean === null
          || b.all_starts.wait_days.mean <= a.all_starts.wait_days.mean + 1e-12),
    }),
    // The waiting hours charged to the limits add up to the waiting hours of the activities.
    args => ({
      args,
      check: (a, b) => close(b.wait_hours_by_limit.reduce((s, x) => s + x.wait_hours, 0),
        b.wait_hours_by_activity.reduce((s, x) => s + x.wait_hours, 0), 1e-9),
    }),
  ],
};
