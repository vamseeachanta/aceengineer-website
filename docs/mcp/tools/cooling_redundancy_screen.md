# `cooling_redundancy_screen`

`cooling_redundancy_screen` compares the redundancy of a data-center cooling plant. For each subsystem in the cooling path (chillers, pumps, CDUs, towers) it gives the units installed and needed, installed and spare capacity, steady-state availability, expected downtime, failure frequency and whether one unit can be taken out for maintenance, for the configuration given and for N, N+1, N+2 and 2N side by side. Failure frequency is unavailable for 2N. Unit availability is A = MTBF / (MTBF + MTTR), exponential failure and repair with each unit repaired on its own. A k-out-of-n subsystem has the binomial availability sum C(n, i) A^i (1 - A)^(n - i) for i = k to n (Rausand, System Reliability Theory, Chapter 4, slide 12); 2N is two independent trains of N units, 1 - (1 - A^N)^2. N is the load over the unit capacity, rounded up. Downtime uses the probability of too few units running, summed directly to preserve rare outages. The subsystems and the header are in series, so plant availability is the product; a looped header is two independent paths, a screening assumption, and plant concurrent maintainability also needs a looped header. The repairable k-out-of-n failure frequency C(n, k) A^k (1 - A)^(n - k) k / MTBF is a frequency balance derived in digitalmodel, with no published locator held. It is a port of digitalmodel `thermal.cooling_redundancy.cooling_redundancy_screen`, part of digitalmodel issue 8044. Not established: failure-rate data (IEEE 493 or another database is not held; MTBF and MTTR come from the caller with their source; without them availability is reported null), and a published repairable k-out-of-n numeric worked example. Common-cause failures, controls, power supply, standby start failures and shared repair crews are not modelled. Overlapping outages can raise or lower availability relative to the independent estimate. The direction of error depends on the failure model. The inputs below are a synthetic plant chosen for hand arithmetic: A = 990 / (990 + 10) = 0.99.

Prompt:

> A data hall needs 2000 kW of cooling from chillers of 1000 kW each, with an MTBF of 990 h and an MTTR of 10 h, on a looped header. How available is the chiller plant with N+1 chillers, and how does that compare with the other redundancy configurations?

Arguments:

```json
{
  "it_load_kw": 2000,
  "subsystems": [
    {
      "name": "chillers",
      "unit_capacity_kw": 1000,
      "configuration": "N+1",
      "mtbf_h": 990,
      "mttr_h": 10
    }
  ],
  "header": "looped"
}
```

Result:

```json
{
  "it_load_kw": 2000,
  "header": "looped",
  "subsystems": [
    {
      "configuration": "N+1",
      "units_installed": 3,
      "units_required": 2,
      "trains": 1,
      "installed_capacity_kw": 3000,
      "spare_capacity_kw": 1000,
      "unit_availability": 0.99,
      "availability": 0.999702,
      "downtime_h_per_yr": 2.6104800000000004,
      "failures_per_yr": 0.520344,
      "concurrently_maintainable": true,
      "name": "chillers",
      "comparison": [
        {
          "configuration": "N",
          "units_installed": 2,
          "units_required": 2,
          "trains": 1,
          "installed_capacity_kw": 2000,
          "spare_capacity_kw": 0,
          "unit_availability": 0.99,
          "availability": 0.9801,
          "downtime_h_per_yr": 174.324,
          "failures_per_yr": 17.3448,
          "concurrently_maintainable": false
        },
        {
          "configuration": "N+1",
          "units_installed": 3,
          "units_required": 2,
          "trains": 1,
          "installed_capacity_kw": 3000,
          "spare_capacity_kw": 1000,
          "unit_availability": 0.99,
          "availability": 0.999702,
          "downtime_h_per_yr": 2.6104800000000004,
          "failures_per_yr": 0.520344,
          "concurrently_maintainable": true
        },
        {
          "configuration": "N+2",
          "units_installed": 4,
          "units_required": 2,
          "trains": 1,
          "installed_capacity_kw": 4000,
          "spare_capacity_kw": 2000,
          "unit_availability": 0.99,
          "availability": 0.99999603,
          "downtime_h_per_yr": 0.0347772,
          "failures_per_yr": 0.010406879999999999,
          "concurrently_maintainable": true
        },
        {
          "configuration": "2N",
          "units_installed": 4,
          "units_required": 2,
          "trains": 2,
          "installed_capacity_kw": 4000,
          "spare_capacity_kw": 0,
          "unit_availability": 0.99,
          "availability": 0.99960399,
          "downtime_h_per_yr": 3.4690476,
          "failures_per_yr": null,
          "concurrently_maintainable": true
        }
      ]
    }
  ],
  "header_availability": null,
  "availability": 0.999702,
  "downtime_h_per_yr": 2.6104800000000004,
  "single_points_of_failure": [],
  "concurrently_maintainable": true
}
```

Warning: header availability not established (no header MTBF and MTTR); header omitted from the product

Warning: looped header assumed to have isolation valves for each segment; valves not checked

Warning: common-cause failures, controls, power supply and shared repair crews are not modelled. Omitted effects can reduce availability. The direction of error depends on the failure model, so actual availability can be higher or lower than this estimate.

With N+1 (2 of 3 chillers) the chiller availability is 0.999702, about 2.61 h of cooling loss per year and 0.52 subsystem failures per year, and one chiller can be taken out for maintenance. N gives 0.9801 (174 h per year) and cannot be maintained without loss of cooling; N+2 gives 0.99999603 (0.035 h per year) and 2N gives 0.99960399 (3.47 h per year): with these MTBF and MTTR values N+1 is above 2N because it needs any 2 of 3 units, not both units of one train. Plant availability with the header omitted is the chiller figure; to include the looped header, supply `header_mtbf_h` and `header_mttr_h` for one path and set `header_basis` to `per_path`. Whole-loop measurements already include redundancy.
