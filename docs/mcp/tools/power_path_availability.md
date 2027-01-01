# `power_path_availability`

`power_path_availability` gives the probability that paralleled power units (UPS modules, generators or feeds on one bus) cannot carry a load. It builds the capacity-outage probability table of independent two-state units by adding one unit at a time, each in service with probability 1 - q or out with probability q, where q is the forced outage rate the caller supplies for that unit. Each row gives the outage in kW, its probability and the probability of that outage or more. The table keeps the full numeric precision of each threshold. For example, a 500 kW outage and the loss of three 166.6666666667 kW units (500.0000000001 kW) have separate rows.

The loss-of-load probability (LOLP) is the probability that available capacity falls more than 10⁻⁹ kW below the load. Availability is 1 − LOLP and annual loss-of-load hours are LOLP × 8760. N counts the fewest serviceable units that carry the load even when the smallest units run first. The same tolerance applies. Units with q = 1 count as installed but cannot carry load or provide reserve. The `n_plus_k` check requires at least N + k serviceable units.

The method is the capacity outage probability table of Billinton and Allan, Reliability Evaluation of Power Systems, 2nd ed. (1996), Chapter 2, cited by chapter. It is a port of digitalmodel `power.datacenter.critical_power_capacity.power_path_availability`, part of digitalmodel issue 8057; the capacity side of the same topology is `critical_power_capacity_screen`. Not established: no failure or forced-outage data are held (IEEE 493 values are not held), so every rate is the caller's and should carry its own source; common-cause failure, repair crews, switching, transfer and controls are not modelled. Dependencies can raise or lower availability. Common-cause failures can defeat redundancy. When both units are needed, two units with outage rates of 0.02 give availability 0.9604 independently or 0.98 if their outages coincide. Up to 24 units and 1000 distinct capacity outages; ratings whose distinct outages would show as the same kW value (for example 200, 66.66666666666667 and 133.33333333333334 kW) are refused, as in digitalmodel. The inputs below are synthetic, chosen for hand arithmetic: P(2 or 3 of 3 units out) = 3(0.02)^2(0.98) + 0.02^3 = 0.001184.

Prompt:

> Three 600 kW UPS modules, each with a forced outage rate of 0.02, carry a 1000 kW load. What is the loss-of-load probability, and is the installation N+1?

Arguments:

```json
{
  "unit_ratings_kw": [
    600,
    600,
    600
  ],
  "forced_outage_rates": [
    0.02,
    0.02,
    0.02
  ],
  "load_kw": 1000,
  "n_plus_k": 1
}
```

Result:

```json
{
  "load_kw": 1000,
  "installed_kw": 1800,
  "units_installed": 3,
  "units_required_n": 2,
  "capacity_outage_table": [
    {
      "capacity_out_kw": 0,
      "probability": 0.9411919999999999,
      "cumulative_probability": 1
    },
    {
      "capacity_out_kw": 600,
      "probability": 0.057623999999999995,
      "cumulative_probability": 0.05880799999999999
    },
    {
      "capacity_out_kw": 1200,
      "probability": 0.001176,
      "cumulative_probability": 0.001184
    },
    {
      "capacity_out_kw": 1800,
      "probability": 0.000008000000000000001,
      "cumulative_probability": 0.000008000000000000001
    }
  ],
  "loss_of_load_probability": 0.001184,
  "availability": 0.998816,
  "loss_of_load_h_per_yr": 10.371839999999999,
  "meets_n_plus_k": true
}
```

Warning: The model assumes independent two-state units and omits shared repair crews and switching. Dependencies can raise or lower availability, and common-cause failures can defeat redundancy.

Two of the three 600 kW modules carry 1000 kW, so N = 2 and three installed modules meet N+1. The load is lost only when two or three modules are out at once, a probability of 0.001184, which is an availability of 0.998816 and 10.372 h of loss of load per year on the stated outage rates. The result is as good as those rates: it assumes independent modules and leaves out common-cause failure, the shared output bus and switching.
