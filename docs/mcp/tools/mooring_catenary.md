# `mooring_catenary`

`mooring_catenary` takes horizontal tension `H` in kN, fairlead `height` above touchdown and total `length` in m, and submerged `weight` in kg/m. It returns horizontal reach, fairlead tension and angle, suspended and grounded lengths, and `submerged_weight_kn_per_m`, the weight in kN/m that the calculation used (kg/m × 9.81 / 1000). The line must be uniform, inextensible and long enough for the suspended arc (LibreTexts §19.3).

A weight above 700 kg/m returns a warning and the same result. A weight in N/m typed as kg/m is 9.81 times too large: 84 mm chain at 1,197 N/m typed as 1197 gives a fairlead tension of 2309.1 kN instead of 1043.7 kN. A slip on a light line stays below 700 kg/m and is not warned; compare `submerged_weight_kn_per_m` with the line's weight in kN/m to see it.

Prompt:

> A 500 m mooring line weighs 1000 kg/m in water. The fairlead is 100 m above touchdown and the horizontal tension is 981 kN. What are the horizontal reach, the fairlead tension and its angle above horizontal, and how much line rests on the seabed?

Arguments:

```json
{
  "H": 981,
  "height": 100,
  "length": 500,
  "weight": 1000
}
```

Result:

```json
{
  "horizontal_tension_kn": 981.0,
  "fairlead_tension_kn": 1962.0,
  "touchdown_tension_kn": 981.0,
  "arc_length_m": 173.20508075688772,
  "horizontal_distance_m": 131.69578969248167,
  "fairlead_angle_deg": 59.99999999999999,
  "catenary_parameter_m": 100.0,
  "grounded_length_m": 326.7949192431123,
  "vertical_height_m": 100.0,
  "submerged_weight_kn_per_m": 9.81
}
```

Warning: The submerged weight is above 700 kg/m. Check that it is in kg/m and not N/m. submerged_weight_kn_per_m gives the weight the calculation used.
