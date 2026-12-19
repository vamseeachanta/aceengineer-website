# `mooring_catenary`

`mooring_catenary` takes horizontal tension `H` in kN, fairlead `height` above touchdown and total `length` in m, and submerged `weight` in kg/m. It returns horizontal reach, fairlead tension and angle, suspended and grounded lengths, and `submerged_weight_kn_per_m`, the weight in kN/m that the calculation used (kg/m × 9.81 / 1000). The line must be uniform, inextensible and long enough for the suspended arc (LibreTexts §19.3).

A `weight` above 700 kg/m, heavier than 200 mm studless chain, returns a warning that it may be N/m typed as kg/m. The result is still returned. A weight in N/m typed as kg/m is 9.81 times too large: 84 mm chain at 1,197 N/m typed as 1197 gives a fairlead tension of 2309.1 kN instead of 1043.7 kN. A slip on a light line stays below that threshold; compare `submerged_weight_kn_per_m` with the line's catalogue weight.

Prompt:

> A 900 m studless chain mooring line weighs 122.06 kg/m in water. The fairlead is 120 m above touchdown and the horizontal tension is 900 kN. What are the horizontal reach, the fairlead tension and its angle above horizontal, and how much line rests on the seabed?

Arguments:

```json
{
  "H": 900,
  "height": 120,
  "length": 900,
  "weight": 122.06
}
```

Result:

```json
{
  "horizontal_tension_kn": 900.0,
  "fairlead_tension_kn": 1043.689032,
  "touchdown_tension_kn": 900.0,
  "arc_length_m": 441.34969268811545,
  "horizontal_distance_m": 419.26600540230015,
  "fairlead_angle_deg": 30.421262579314735,
  "catenary_parameter_m": 751.623130149558,
  "grounded_length_m": 458.65030731188455,
  "vertical_height_m": 120.0,
  "submerged_weight_kn_per_m": 1.1974086
}
```
