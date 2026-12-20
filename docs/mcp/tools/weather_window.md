# `weather_window`

Units: the target is read in percent, so 80 means 80 percent. `pass_fail` is `CHECK_UNITS` when the check would pass with a target of 1 or less, which is the size of a fraction. Operations from 10 minutes (0.167 h) are ordinary. For up to 3 h, the reply states in `assumptions` when the same number in days would not pass.

Workability counts the hours in continuous runs long enough for the operation, divided by all record hours, as a percentage. Calm hours include shorter runs too. The reply gives summary statistics only.

## Window starts needed from digitalmodel

At digitalmodel `5fa60867f`, `weather_window.workflow.assess_weather_window` reports counts and statistics. The forecast helper reports only the first viable start. Extend the workflow to return `windows` in time order. In the same pass that counts consecutive samples at or below the limit, retain the first sample index of each run. Return `start_hours` from the start of the record (zero-based index times step) and `duration_hours` (sample count times step). Use the existing limit comparison and unrounded step. Include short runs and runs touching either end. Return an empty list when none qualify. Calendar times need a separate record start with a time zone.

For 3-hour steps, Hs of 1, 3, 1, 1, 3, 1 m and a 1 m limit, expect (start, duration) in hours of (0, 3), (6, 6) and (15, 3). A 6-hour job has 6 usable hours and 12 calm hours out of 18. Add this case, all calm, none calm and half-hour steps to digitalmodel, then carry the returned pairs through the parity adapter and check them against the MCP reply.

Prompt:

> Does a 12-hour lift fit in this 3-hourly Hs series with a limit of 1.5 m: 1, 1, 2.5, 1, 1.5, 1, 1 and 3 m?

Arguments:

```json
{
  "hs_series_m": [1, 1, 2.5, 1, 1.5, 1, 1, 3],
  "time_step_hours": 3,
  "hs_limit_m": 1.5,
  "required_duration_hours": 12
}
```

Result:

```json
{
  "pass_fail": "PASS",
  "operation_fits_a_window": true,
  "workability_pct": 50.0,
  "calm_hours_pct": 75.0,
  "workability_basis": "workability_pct = 100 x hours in continuous windows at least the required duration / record hours; calm_hours_pct = 100 x hours with Hs at or below the limit / record hours; required_workability_pct is judged on workability_pct",
  "record_hours": 24,
  "number_of_windows": 2,
  "number_of_windows_long_enough": 1,
  "longest_window_hours": 12,
  "mean_window_hours": 9,
  "p10_window_hours": 6.6,
  "p90_window_hours": 11.4
}
```
