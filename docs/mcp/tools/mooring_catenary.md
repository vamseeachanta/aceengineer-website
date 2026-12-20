# `mooring_catenary`

`mooring_catenary` takes `horizontal_tension_kn`, the fairlead height above touchdown `height_m`, the total line length `length_m` and `submerged_weight_kg_per_m`. The earlier names `H`, `height`, `length` and `weight` still work. It returns horizontal reach, fairlead tension and angle, suspended and grounded lengths, and `submerged_weight_kn_per_m`, the weight in kN/m that the calculation used (kg/m × 9.81 / 1000). The line must be uniform, inextensible and long enough for the suspended arc (LibreTexts §19.3).

A `submerged_weight_kg_per_m` above 700, heavier than 200 mm studless chain, returns a warning that it may be N/m typed as kg/m. The result is still returned. A weight in N/m typed as kg/m is 9.81 times too large: 84 mm chain at 1,197 N/m typed as 1197 gives a fairlead tension of 2309.1 kN instead of 1043.7 kN. A slip on a light line stays below that threshold; compare `submerged_weight_kn_per_m` with the line's catalogue weight.

A tension below 2 % of the breaking load of studless chain of the same weight returns a question: is it in tonnes-force? The warning gives the fairlead tension for both readings. A slip on wire or fibre rope can stay below that limit. Feet and lb/ft give values of ordinary size, so no warning can see them; the reply states what the fairlead tension would be in those units.

Prompt:

> A 900 m studless chain mooring line weighs 122.06 kg/m in water. The fairlead is 120 m above touchdown and the horizontal tension is 900 kN. What are the horizontal reach, the fairlead tension and its angle above horizontal, and how much line rests on the seabed?

Arguments:

```json
{
  "horizontal_tension_kn": 900,
  "height_m": 120,
  "length_m": 900,
  "submerged_weight_kg_per_m": 122.06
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
