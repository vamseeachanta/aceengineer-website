# `generation_capacity_reliability`

`generation_capacity_reliability` checks a set of generating units against a constant load. It builds the exact capacity outage probability table of independent two-state units, each in service or on forced outage with probability equal to its forced outage rate, by adding one unit at a time (Billinton and Allan, Reliability Evaluation of Power Systems, 2nd ed., 1996, chapter 2). From the table it gives the loss-of-load probability (the probability that available capacity is below the load), the loss-of-load expectation in hours per year for that load held all year, the expected available capacity, and a deterministic N+k check that removes the k largest units. It is a port of digitalmodel `power.generation_screens.generation_capacity_reliability`, part of digitalmodel issue 8065. Not established: forced outage rates (IEEE 493 or another database is not held; the rates come from the caller with their source). The model omits common-cause outages, fuel supply limits, derated states and planned maintenance. Their effect on loss-of-load probability depends on the load and outage model. If the two units below always fail together at the same marginal rates, the probability of losing load at 60 MW falls from 0.0396 to 0.02.

Holding the annual peak load all year gives an upper bound on loss-of-load expectation. A load duration curve reduces it only when demand falls to or below an available capacity that occurs with positive probability and cannot serve the peak. The plant needs two units at either 55 MW or 60 MW, so alternating between those loads leaves the expectation unchanged at 346.896 h/year. The inputs below are a synthetic plant chosen for hand arithmetic.

Prompt:

> An on-site plant has two 50 MW generating units, each with a forced outage rate of 0.02, and serves a constant 60 MW load. What is the loss-of-load probability, and does the plant pass an N+1 check?

Arguments:

```json
{
  "unit_ratings_mw": [
    50,
    50
  ],
  "forced_outage_rates": [
    0.02,
    0.02
  ],
  "load_mw": 60,
  "n_plus_k": 1
}
```

Result:

```json
{
  "installed_capacity_mw": 100,
  "load_mw": 60,
  "capacity_outage_table": [
    {
      "capacity_out_mw": 0,
      "capacity_available_mw": 100,
      "probability": 0.9603999999999999,
      "cumulative_probability": 0.9999999999999999
    },
    {
      "capacity_out_mw": 50,
      "capacity_available_mw": 50,
      "probability": 0.0392,
      "cumulative_probability": 0.039599999999999996
    },
    {
      "capacity_out_mw": 100,
      "capacity_available_mw": 0,
      "probability": 0.0004,
      "cumulative_probability": 0.0004
    }
  ],
  "loss_of_load_probability": 0.039599999999999996,
  "probability_load_served": 0.9604,
  "loss_of_load_expectation_h_per_yr_constant_load": 346.89599999999996,
  "expected_available_capacity_mw": 98,
  "expected_capacity_availability": 0.98,
  "n_plus_k": {
    "k": 1,
    "capacity_after_outage_mw": 50,
    "margin_mw": -10,
    "passes": false
  }
}
```

Warning: The model omits common-cause outages, fuel supply limits, derated states and planned maintenance. Outage dependence can increase or decrease LOLP depending on the load and outage model.

The table has three states: both units in service with probability 0.98^2 = 0.9604, one 50 MW unit out with 2 x 0.02 x 0.98 = 0.0392 and both out with 0.02^2 = 0.0004. At 60 MW the load is lost whenever a unit is out, so the loss-of-load probability is 0.0392 + 0.0004 = 0.0396, or 346.9 h per year at constant load. Expected available capacity is 98 MW. With one unit out, 50 MW remains, 10 MW short of the load, so the N+1 check fails; at a load of 50 MW it passes with zero margin and the loss-of-load probability falls to 0.0004.
