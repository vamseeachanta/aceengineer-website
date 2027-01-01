# `resource_volumetrics`

`resource_volumetrics` estimates oil in place and recoverable oil. It uses the equation OOIP = 7758 A h phi (1 - Sw) / Bo from the “Volumetric estimation” section of *Reserves estimation* on the AAPG Wiki. Recoverable oil equals OOIP times the recovery factor.

Each input is a single value, a uniform range (low, high) or a triangular range (low, most likely, high). The tool samples the inputs independently. It defaults to 10,000 draws and seed 42. Repeating a run with the same inputs, draw count and seed gives the same result.

The tool uses the SPE PRMS equal-or-exceed convention. P90 is the low estimate (10th percentile), P50 the median and P10 the high estimate (90th percentile). The probability of equalling or exceeding an estimate can be higher than its label when draws tie. If a volume is constant, all three estimates are identical. The tool warns separately for each constant volume, which is equalled with probability 1 and exceeded with probability 0.

This oil-only screening estimate applies no risk weighting. It does not classify reserves or resources or provide investment advice. The example inputs are invented.

Prompt:

> A prospect covers 800 to 1,500 acres (most likely 1,000) with 30 to 70 ft of net pay (most likely 50) and porosity 0.15 to 0.25 (most likely 0.20). Water saturation is 0.30, the formation volume factor 1.2 rb/STB and the recovery factor 0.2 to 0.4. What are the low, best and high estimates of oil in place and of recoverable oil?

Arguments:

```json
{
  "area_acres": [
    800,
    1000,
    1500
  ],
  "net_pay_ft": [
    30,
    50,
    70
  ],
  "porosity": [
    0.15,
    0.2,
    0.25
  ],
  "water_saturation": [
    0.3
  ],
  "oil_fvf_rb_per_stb": [
    1.2
  ],
  "recovery_factor": [
    0.2,
    0.4
  ]
}
```

Result:

```json
{
  "oil_in_place_stb": {
    "p90_stb": 35294348.40220405,
    "p50_stb": 48729073.08109073,
    "p10_stb": 65722979.159152925,
    "mean_stb": 49805211.66429734
  },
  "recoverable_stb": {
    "p90_stb": 9497728.342367869,
    "p50_stb": 14376298.251544494,
    "p10_stb": 21278921.360220514,
    "mean_stb": 14970810.884206159
  },
  "input_distributions": {
    "area_acres": {
      "distribution_form": "triangular",
      "given_values": [
        800,
        1000,
        1500
      ]
    },
    "net_pay_ft": {
      "distribution_form": "triangular",
      "given_values": [
        30,
        50,
        70
      ]
    },
    "porosity": {
      "distribution_form": "triangular",
      "given_values": [
        0.15,
        0.2,
        0.25
      ]
    },
    "water_saturation": {
      "distribution_form": "constant",
      "given_values": [
        0.3
      ]
    },
    "oil_fvf_rb_per_stb": {
      "distribution_form": "constant",
      "given_values": [
        1.2
      ]
    },
    "recovery_factor": {
      "distribution_form": "uniform",
      "given_values": [
        0.2,
        0.4
      ]
    }
  },
  "draws": 10000,
  "seed": 42,
  "percentile_convention": "equalled or exceeded: P90 <= P50 <= P10",
  "reserves_classification": "NOT_EVALUATED"
}
```

## Continual improvement

Compare the simulated percentiles with a published example when one provides the input distributions, sampling method and percentile convention.
