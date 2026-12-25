# `weather_window`

Units: the target is read in percent, so 80 means 80 percent. `pass_fail` is `CHECK_UNITS` when the check would pass with a target of 1 or less, which is the size of a fraction. Operations from 10 minutes (0.167 h) are ordinary. For up to 3 h, the reply states in `assumptions` when the same number in days would not pass.

Workability counts the hours in continuous runs long enough for the operation, divided by all record hours, as a percentage. Calm hours include shorter runs too.

`windows` lists the first 20 calm runs in time order, including short runs. Each run starts `start_hours` hours after the record begins and lasts `duration_hours` hours. The first sample starts at hour zero. An empty list means no sample met the limit.

`max_windows` gives the list limit. `windows_truncated` is true when more runs exist. `number_of_windows` and all statistics cover the full record.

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
  "windows": [
    {"start_hours": 0, "duration_hours": 6},
    {"start_hours": 9, "duration_hours": 12}
  ],
  "max_windows": 20,
  "windows_truncated": false,
  "number_of_windows_long_enough": 1,
  "longest_window_hours": 12,
  "mean_window_hours": 9,
  "p10_window_hours": 6.6,
  "p90_window_hours": 11.4
}
```
