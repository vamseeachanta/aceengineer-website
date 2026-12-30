# `rainflow_cycle_count`

`rainflow_cycle_count` counts the cycles in a stress history by rainflow counting and returns the range, mean and count (1.0 or 0.5) of each cycle, with a stress-range histogram in the form `sn_fatigue_life` takes, so the two tools can be called one after the other. Supply `stress_history_mpa`, 2 to 5,000 values in time order; `bin_width_mpa` sets bins from 0 in steps of that width, otherwise the counted ranges are split into 20 equal bins. Closed loops are full cycles and the reversals left in the residual at the end of the history are half cycles; the history is not repeated. A history with no reversal is refused. It is a port of digitalmodel `fatigue.rainflow.rainflow_count` (four-point counting) and `fatigue.rainflow.stress_histogram`.

Prompt:

> A weld sees the stress history in the arguments, the nine-value worked history of the rainflow standard. How many cycles of each stress range does rainflow counting give, in bins of 1 MPa?

Arguments:

```json
{
  "stress_history_mpa": [
    -2,
    1,
    -3,
    5,
    -1,
    3,
    -4,
    4,
    -2
  ],
  "bin_width_mpa": 1
}
```

Result:

```json
{
  "cycles": [
    {
      "stress_range_mpa": 4,
      "mean_stress_mpa": 1,
      "count": 1
    },
    {
      "stress_range_mpa": 3,
      "mean_stress_mpa": -0.5,
      "count": 0.5
    },
    {
      "stress_range_mpa": 4,
      "mean_stress_mpa": -1,
      "count": 0.5
    },
    {
      "stress_range_mpa": 8,
      "mean_stress_mpa": 1,
      "count": 0.5
    },
    {
      "stress_range_mpa": 9,
      "mean_stress_mpa": 0.5,
      "count": 0.5
    },
    {
      "stress_range_mpa": 8,
      "mean_stress_mpa": 0,
      "count": 0.5
    },
    {
      "stress_range_mpa": 6,
      "mean_stress_mpa": 1,
      "count": 0.5
    }
  ],
  "full_cycles": 1,
  "half_cycles": 6,
  "total_cycles": 4,
  "max_stress_range_mpa": 9,
  "residual_turning_points_mpa": [
    -2,
    1,
    -3,
    5,
    -4,
    4,
    -2
  ],
  "stress_histogram": [
    {
      "stress_range_mpa": 3.5,
      "cycles": 0.5
    },
    {
      "stress_range_mpa": 4.5,
      "cycles": 1.5
    },
    {
      "stress_range_mpa": 6.5,
      "cycles": 0.5
    },
    {
      "stress_range_mpa": 8.5,
      "cycles": 1.5
    }
  ],
  "bin_edges_mpa": [
    0,
    1,
    2,
    3,
    4,
    5,
    6,
    7,
    8,
    9
  ]
}
```

This is the worked history of ASTM E1049-85 (Reapproved 2017), Sec. 5.4.4: one closed loop of range 4 and half cycles of 3, 4, 8, 9, 8 and 6 MPa, 4.0 cycles in all. The histogram can be passed unchanged as `stress_histogram` to `sn_fatigue_life`.
