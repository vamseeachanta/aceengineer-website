'use strict';

const { server } = require('./mcp-tools/_helpers');

const assess = series => server().call('weather_window', {
  hs_series_m: series, time_step_hours: 0.5, hs_limit_m: 1, required_duration_hours: 1,
}).structuredContent.result;

test('the list includes short runs and counts a sample on the limit at either end', () => {
  const result = assess([1, 3, 1, 1, 3, 1]);
  expect(result.windows).toEqual([
    { start_hours: 0, duration_hours: 0.5 },
    { start_hours: 1, duration_hours: 1 },
    { start_hours: 2.5, duration_hours: 0.5 },
  ]);
  expect(result.number_of_windows_long_enough).toBe(1);
  expect(result.windows_truncated).toBe(false);
});

test('only the list stops at 20, even when the only usable run comes later', () => {
  const series = Array.from({ length: 40 }, (_, i) => i % 2 ? 2 : 1);
  const exact = assess(series);
  expect(exact.max_windows).toBe(20);
  expect(exact.windows).toEqual(Array.from({ length: 20 }, (_, start_hours) => ({ start_hours, duration_hours: 0.5 })));
  expect(exact.windows_truncated).toBe(false);
  expect(exact.operation_fits_a_window).toBe(false);

  const more = assess([...series, 1, 1]);
  expect(more.windows).toEqual(exact.windows);
  expect(more.windows_truncated).toBe(true);
  expect(more.number_of_windows).toBe(21);
  expect(more.operation_fits_a_window).toBe(true);
  expect(more.number_of_windows_long_enough).toBe(1);
  expect(more.longest_window_hours).toBe(1);
  expect(more.workability_pct).toBeCloseTo(100 / 21, 12);
  expect(more.calm_hours_pct).toBeCloseTo(1100 / 21, 12);
});
