# `interconnection_queue_screen`

To check whether a request fits, supply an ISO, a state or county and the available headroom. The screen subtracts the active MW of every resource type in that ISO and place (`active_mw_any_type`) from `headroom_mw`. For example, with 500 MW of headroom, 350 MW of active solar and 80 MW of active storage leave 500 - 350 - 80 = 70 MW, so a 120 MW solar request exceeds the available headroom. The remaining headroom and fit decision are withheld in the five cases below.

The screen selects records in the requested ISO whose state or county matches `state_or_county`, ignoring case. By default the counts, active MW, withdrawal shares and median use the requested resource type. Set `same_resource_type_only` to false to include every type. The screen reports withdrawals as a share of exited entries (withdrawn plus operational) and of all matched entries. The median uses days from queue entry to agreement for records with both dates. Pending requests can bias it in either direction.

The screen adds and subtracts the decimal values of the parsed MW inputs before converting the results back to numbers. A request fits when it is at most the remaining headroom. The shared comparison treats values within a relative tolerance of `1e-9` as equal, with no allowance at zero. For example, 500 − 350.1 = 149.9 MW, so a 149.9 MW request fits. The digitalmodel version used for the parity cases (`46ec05b5`) can flag this exact fit as an excess because it subtracts in binary floating point.

The screen returns null for remaining headroom and a flag starting with "not established" in these cases.

- The caller omits `headroom_mw`.
- No entry matches the selection.
- An active record in the place has an incomplete capacity (`mw_complete` is false).
- A county selection leaves an active record in the same ISO and state without a county.
- The county name appears in more than one state in the ISO.

These definitions come from digitalmodel `economics.interconnection_queue_screen.interconnection_queue_screen` (issue 8068). The screen holds no queue data. The source and retrieval date read "not established" unless supplied. The result is a screening estimate. It cannot establish system impact, cost allocation or queue position.

## Inputs

Supply `iso`, `state_or_county`, `resource_type`, a positive `mw_requested` up to 100,000 MW and a list of up to 2,000 `queue_entries`. Each record requires an ISO, state, resource type, MW, status (`active`, `withdrawn` or `operational`) and queue date. County and agreement date are optional. Use finite, nonnegative numbers for record MW and optional headroom. The two switches `same_resource_type_only` and `mw_complete` take booleans and default to true.

Use nonblank names up to 80 characters and an optional `queue_basis` up to 300 characters. Dates, including optional `retrieval_date`, must be calendar dates in `YYYY-MM-DD` form (years 0100 through 9999), without surrounding spaces. Agreement cannot precede queue entry. Omit unavailable optional fields instead of sending null.

## Worked example

The records below are invented for hand calculation.

Prompt:

> A 120 MW solar request in ISO-A, Texas. The queue records are: an operational 100 MW solar project in Alpha county queued 2020-01-01 with an agreement on 2021-01-01; an active 200 MW solar project in Beta county queued 2021-03-01 with an agreement on 2023-03-01; a withdrawn 50 MW solar project in Alpha queued 2019-06-01; an active 150 MW solar project in Alpha queued 2024-01-01; and a withdrawn 80 MW storage project in Alpha queued 2022-01-01. The headroom from our own study is 500 MW. What is the median time from queue entry to agreement for nearby solar, what share of exited solar entries withdrew, and does the request fit the headroom?

Arguments:

```json
{
  "iso": "ISO-A",
  "state_or_county": "TX",
  "mw_requested": 120,
  "resource_type": "solar",
  "queue_entries": [
    {
      "iso": "ISO-A",
      "state": "TX",
      "county": "Alpha",
      "resource_type": "solar",
      "mw": 100,
      "status": "operational",
      "queue_date": "2020-01-01",
      "agreement_date": "2021-01-01"
    },
    {
      "iso": "ISO-A",
      "state": "TX",
      "county": "Beta",
      "resource_type": "solar",
      "mw": 200,
      "status": "active",
      "queue_date": "2021-03-01",
      "agreement_date": "2023-03-01"
    },
    {
      "iso": "ISO-A",
      "state": "TX",
      "county": "Alpha",
      "resource_type": "solar",
      "mw": 50,
      "status": "withdrawn",
      "queue_date": "2019-06-01"
    },
    {
      "iso": "ISO-A",
      "state": "TX",
      "county": "Alpha",
      "resource_type": "solar",
      "mw": 150,
      "status": "active",
      "queue_date": "2024-01-01"
    },
    {
      "iso": "ISO-A",
      "state": "TX",
      "county": "Alpha",
      "resource_type": "storage",
      "mw": 80,
      "status": "withdrawn",
      "queue_date": "2022-01-01"
    }
  ],
  "headroom_mw": 500
}
```

Result:

```json
{
  "iso": "ISO-A",
  "state_or_county": "TX",
  "resource_type": "solar",
  "mw_requested": 120,
  "nearby_entries_any_type": 5,
  "active_mw_any_type": 350,
  "matched_entries": 4,
  "active_entries": 2,
  "active_mw": 350,
  "withdrawn_entries": 1,
  "withdrawal_share_of_exited": 0.5,
  "withdrawal_share_of_matched": 0.25,
  "study_durations_days": [
    366,
    730
  ],
  "median_study_duration_days": 548,
  "headroom_mw": 500,
  "remaining_headroom_mw": 150,
  "headroom_flag": "within headroom",
  "queue_basis": "not established",
  "retrieval_date": "not established"
}
```

Warning: median study duration rests on 2 entries

Warning: queue_basis not given: the queue source is not established; cite the file and its retrieval date

Four solar records are in ISO-A, Texas; the storage record is nearby but of another type. Two solar entries reached an agreement, 366 days (2020 is a leap year) and 730 days after entering the queue, so the median is (366 + 730) / 2 = 548 days. Of the two solar entries that have left the queue, one withdrew: 0.5. The active entries of every type in Texas are the two solar ones, 200 + 150 = 350 MW (the storage record is withdrawn, so it adds nothing), which leaves 500 - 350 = 150 MW of headroom, so the 120 MW request fits.

## Continual improvement

Add decimal boundary cases to the shared parity suite once the engine uses the same comparison.
