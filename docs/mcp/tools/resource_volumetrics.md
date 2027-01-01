# `resource_volumetrics`

`resource_volumetrics` returns the oil in place and the recoverable oil of a reservoir by the volumetric equation OOIP = 7758 A h phi (1 - Sw) / Bo (AAPG Wiki, Reserves estimation, 2022). Each input is one value, a uniform range (low, high) or a triangular range (low, most likely, high). With ranges the tool draws 10,000 independent samples with a fixed seed and gives P90, P50 and P10 in the equal-or-exceed convention of the SPE PRMS ranges: P90 is the volume equalled or exceeded with 90 % probability. Where draws are tied or constant, a percentile is equalled or exceeded with a higher probability than its label; a volume that is the same in every draw is equalled with probability 1 and exceeded with probability 0, and the tool then warns that it is deterministic. The same inputs and seed give the same answer in every run. The inputs are independent, oil only, with no risk weighting; the result is a volumetric screening estimate, not a reserves or resources classification, and not investment advice. The inputs below are invented.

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
