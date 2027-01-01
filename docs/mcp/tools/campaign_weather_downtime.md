# `campaign_weather_downtime`

`campaign_weather_downtime` replays a sequence of marine activities through an hourly weather record from every UTC midnight and reports how long the campaign waits on weather. Supply `first_hour_utc`, the hourly `hs_m` record (null for a missing hour) and up to 20 `activities` in order, each with its length in hours, its Hs limit and, optionally, peak period, wind and current limits; give `tp_s`, `wind_m_s` or `current_m_s` when an activity limits it. A continuous activity needs an unbroken run of its length with every limit met; an interruptible one uses any workable hour. A missing reading blocks work. The result gives waiting time, campaign length and, with `day_rate`, cost as mean, P50, P80 and P90 for all starts and by start month, the best start months and dates by P80 wait, the dates whose P80 wait is under `p80_wait_limit_days`, and the waiting hours by activity and by limit. Starts that the record cuts off are counted as censored. It is a port of digitalmodel `marine_ops.installation.weather_downtime.HourlyCampaign`; the year-resampled 95 % ranges are not returned.

Prompt:

> The arguments hold an hourly Hs record of two days with a short spell of high waves early on the first day. A 6-hour continuous lift needs Hs below 2 m. Starting at each midnight, how long does it wait on weather, and what does it cost at 1000 per day?

Arguments:

```json
{
  "first_hour_utc": "2026-01-01T00:00Z",
  "hs_m": [
    1,
    1,
    1,
    1,
    2.5,
    2.5,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    1
  ],
  "activities": [
    {
      "name": "lift",
      "hours": 6,
      "hs_limit_m": 2
    }
  ],
  "day_rate": 1000
}
```

Result:

```json
{
  "record_hours": 48,
  "best_months": [
    1
  ],
  "best_dates": [
    "01-02"
  ],
  "p80_wait_limit_days": null,
  "dates_under_limit": null,
  "all_starts": {
    "attempted": 2,
    "completed": 2,
    "censored": 0,
    "attempted_years": 1,
    "completed_years": 1,
    "wait_days": {
      "mean": 0.125,
      "p50": 0.125,
      "p80": 0.2,
      "p90": 0.225
    },
    "length_days": {
      "mean": 0.375,
      "p50": 0.375,
      "p80": 0.45,
      "p90": 0.475
    },
    "cost": {
      "mean": 375,
      "p50": 375,
      "p80": 450,
      "p90": 475
    }
  },
  "by_month": [
    {
      "month": 1,
      "attempted": 2,
      "completed": 2,
      "censored": 0,
      "attempted_years": 1,
      "completed_years": 1,
      "wait_days": {
        "mean": 0.125,
        "p50": 0.125,
        "p80": 0.2,
        "p90": 0.225
      },
      "length_days": {
        "mean": 0.375,
        "p50": 0.375,
        "p80": 0.45,
        "p90": 0.475
      },
      "cost": {
        "mean": 375,
        "p50": 375,
        "p80": 450,
        "p90": 475
      }
    }
  ],
  "wait_hours_by_activity": [
    {
      "activity": "lift",
      "wait_hours": 6
    }
  ],
  "wait_hours_by_limit": [
    {
      "limit": "hs",
      "wait_hours": 6
    },
    {
      "limit": "tp",
      "wait_hours": 0
    },
    {
      "limit": "wind",
      "wait_hours": 0
    },
    {
      "limit": "current",
      "wait_hours": 0
    },
    {
      "limit": "missing",
      "wait_hours": 0
    }
  ],
  "attribution": "Completed starts only. Split each blocked hour equally among failed limits and one missing-data share if needed. Charge a run too short for continuous work to the failures that end it.",
  "day_rate": 1000
}
```

Warning: The finished starts cover 1 start year(s). Month and date statistics from a few years do not establish long-term weather downtime.
