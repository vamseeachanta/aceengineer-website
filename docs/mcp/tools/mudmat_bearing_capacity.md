# `mudmat_bearing_capacity`

`mudmat_bearing_capacity` returns the ultimate vertical and sliding capacity in kN of a rectangular mudmat using digitalmodel’s factors on the effective area, both utilisations, the governing check and every factor. Supply the plan size, embedment, submerged unit weight, `vertical_load_kn` and `condition`: `undrained` needs `undrained_shear_strength_kpa`, `drained` needs `friction_angle_deg`. Horizontal load and moment default to zero.

For the depth factors, digitalmodel uses k = D/B' up to D/B' = 1 and k = arctan(D/B') above 1, where B' is the shorter effective dimension. Attribution of the arctan rule to Brinch Hansen (1970) is assumed. The [publisher’s record for DGI Bulletin No. 28](https://www.geo.dk/bibliotek/197x/a-reversed-and-extended-formula-for-bearing-capacity-test-and-formulas-concerning-secondary-consolidation/) does not show the equation. No safety factor is applied. Layered soil, skirts and settlement are not covered.

Prompt:

> A rectangular mudmat is 4 m wide and 8 m long, with its base 0.5 m below the seabed. The soil is undrained clay with a shear strength of 10 kPa and a submerged unit weight of 6 kN/m³. The loads at the base are 800 kN vertical, 100 kN horizontal and a 200 kNm moment across the width. What are the bearing and sliding capacities, and which check governs?

Arguments:

```json
{
  "width_b_m": 4,
  "length_l_m": 8,
  "embedment_depth_m": 0.5,
  "condition": "undrained",
  "submerged_unit_weight_kn_m3": 6,
  "undrained_shear_strength_kpa": 10,
  "vertical_load_kn": 800,
  "horizontal_load_kn": 100,
  "moment_knm": 200
}
```

Result:

```json
{
  "vertical_capacity_kn": 1575.0469108865736,
  "bearing_utilisation": 0.5079213796557274,
  "sliding_capacity_kn": 280.0,
  "sliding_utilisation": 0.35714285714285715,
  "governing_check": "bearing",
  "ultimate_bearing_pressure_kpa": 56.2516753888062,
  "effective_width_m": 3.5,
  "effective_length_m": 8.0,
  "effective_area_m2": 28.0,
  "bearing_factors": {
    "nc": 5.141592653589793,
    "nq": 1.0,
    "ngamma": 0.0
  },
  "shape_factors": {
    "sc": 1.0875,
    "sq": 1.0,
    "sgamma": 1.0
  },
  "depth_factors": {
    "dc": 1.0571428571428572,
    "dq": 1.0,
    "dgamma": 1.0
  },
  "inclination_factors": {
    "ic": 0.9008918628686365,
    "iq": 1.0,
    "igamma": 1.0
  }
}
```
