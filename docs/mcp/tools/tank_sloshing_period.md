# `tank_sloshing_period`

`tank_sloshing_period` returns the first-mode convective period in seconds of a vertical cylindrical ground-supported tank (API 650 Annex E, E.4.5.2). Supply `tank_diameter_m` and `liquid_height_m`. Wave height, freeboard and seismic forces are not calculated.

Prompt:

> A vertical cylindrical storage tank on the ground is 40 m in diameter and holds liquid to a height of 20 m. What is its first-mode sloshing period?

Arguments:

```json
{
  "tank_diameter_m": 40,
  "liquid_height_m": 20
}
```

Result:

```json
{
  "convective_period_s": 6.748183161984076,
  "sloshing_period_coefficient_ks": 0.5927674683296293,
  "liquid_height_to_diameter": 0.5
}
```
