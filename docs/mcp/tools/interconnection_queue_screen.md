# `interconnection_queue_screen`

`interconnection_queue_screen` screens a grid connection request against the queue records the caller supplies. It selects the records in the same ISO whose state or county equals `state_or_county` (case ignored) and, unless `same_resource_type_only` is false, of the same resource type. Over that selection it gives the number and active MW of the entries, the withdrawal share of exited entries, withdrawn / (withdrawn + operational), and of all matched entries, the days from `queue_date` to `agreement_date` for each entry that has both, and their median. With the caller's `headroom_mw` it gives the remaining headroom, `headroom_mw` less the active MW of every resource type in that ISO and place (`active_mw_any_type`), not only of the selected type, and flags whether `mw_requested` fits (it fits when `mw_requested` is at most the remaining headroom). For example, 500 MW of headroom with 350 MW of active solar and 80 MW of active storage in the place leaves 500 - 350 - 80 = 70 MW, so a 120 MW solar request exceeds it. The remaining headroom is withheld (null, flag "not established") when `headroom_mw` is not given, when no record matches, when an active record in the place has an incomplete capacity (`mw_complete` false), when a county selection leaves an active record in the same ISO and state without a county, or when the county name appears in more than one state. These are this screen's definitions, not those of a published queue statistic. It is a port of digitalmodel `economics.interconnection_queue_screen.interconnection_queue_screen`, part of digitalmodel issue 8068. No queue data is held: `queue_basis` and `retrieval_date` read "not established" unless the caller names them, and the flag is not established without `headroom_mw`. The result is not a system impact study, a cost allocation or a queue position forecast. Up to 2000 records per call. The inputs below are invented and chosen for hand arithmetic.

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
