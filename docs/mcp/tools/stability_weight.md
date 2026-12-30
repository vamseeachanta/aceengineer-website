# `stability_weight`

`stability_weight` checks lateral slip and uplift for one extreme cycle under DNV-RP-F109 §3.6.2 (static only). Supply positive submerged weight and nonnegative horizontal and lift peaks in N/m, the friction coefficient `mu_soil` and the safety factor `gamma_sc`. Passive resistance defaults to zero. A positive `passive_resistance_n_per_m` requires `passive_resistance_basis` of `initial_penetration` or `prior_loading`. The governing check sets the required weight. The margin is supplied minus required weight in N/m. The ratio is null for zero required weight. `is_stable` is null when the pipe would pass but a load or weight looks as if it was entered in another unit, for example kN/m. The warning names the field, the value as read and the ordinary range. The tool compares the loads with each other and with the weight: lift up to 10 times the horizontal load, horizontal load up to 100 times the lift, and loads that use at least 1 % of the sliding resistance are ordinary. At either ratio limit, the tool withholds a pass if reading the smaller load in kN/m would cause failure. With zero lift, a horizontal load in kN/m can only be noted in `assumptions`.

Prompt:

> A pipe weighs 600 N/m in water. In the extreme cycle the horizontal peak load is 200 N/m and the lift peak is 100 N/m. With a soil friction coefficient of 0.5, a safety factor of 1.25 and no passive resistance, is the pipe stable, and what submerged weight does it need?

Arguments:

```json
{
  "submerged_weight_n_per_m": 600,
  "horizontal_peak_n_per_m": 200,
  "lift_peak_n_per_m": 100,
  "mu_soil": 0.5,
  "gamma_sc": 1.25
}
```

Result:

```json
{
  "required_weight_n_per_m": 625.0,
  "supplied_weight_n_per_m": 600,
  "weight_margin_ratio": 0.96,
  "weight_margin_n_per_m": -25.0,
  "governing_check": "absolute_lateral",
  "is_stable": false,
  "lateral_utilisation": 1.0416666666666667,
  "vertical_utilisation": 0.20833333333333334,
  "required_lateral_weight_n_per_m": 625.0,
  "required_vertical_weight_n_per_m": 125.0
}
```

Warning: The supplied submerged weight fails the lateral slip check.
