# `pile_axial_capacity_clay`

`pile_axial_capacity_clay` returns the ultimate, unfactored axial capacity in kN of a pile in one clay layer. The API RP 2GEO section numbers for the alpha method (8.1.3) and tip resistance (8.1.2) are assumed from digitalmodel’s page proof. The published edition remains unverified.

Supply `outside_diameter_m`, `embedded_length_m`, `undrained_shear_strength_kpa` and `effective_overburden_kpa`. The optional `bearing_capacity_factor` defaults to 9. Give exactly one of the following inputs.

- `wall_thickness_m` for an open-ended pile. The tip resistance is the lesser of the plugged value (gross tip area) and the unplugged value (wall annulus plus internal shaft friction).
- `tip_condition`: `closed` for a closed-ended pile, `plugged` for an open-ended pile shown to plug, or `open_lower_bound` for an open-ended pile whose wall is not known. The last gives the lowest tip resistance for any wall.

The effective overburden input is the shaft average. With zero surface surcharge and uniform submerged unit weight, stress rises linearly from zero to twice this value at the tip. The calculation integrates local adhesion over the shaft, applying the cap at each depth. The reported adhesion factor and unit shaft friction are depth averages. The strength ratio uses the input average stress.

The result field `tip_condition` states the basis of `end_bearing_kn`.

Prompt:

> What is the ultimate axial capacity of a 1 m diameter open-ended pile with a 0.025 m wall, embedded 30 m in clay with an undrained shear strength of 60 kPa, shaft-average effective stress of 150 kPa and zero surface surcharge? Split it into shaft friction and end bearing.

Arguments:

```json
{
  "outside_diameter_m": 1,
  "embedded_length_m": 30,
  "undrained_shear_strength_kpa": 60,
  "effective_overburden_kpa": 150,
  "wall_thickness_m": 0.025
}
```

Result:

```json
{
  "total_capacity_kn": 4646.415534659304,
  "shaft_friction_kn": 4222.300526424682,
  "end_bearing_kn": 424.11500823462205,
  "alpha": 0.7466666666666667,
  "unit_shaft_friction_kpa": 44.800000000000004,
  "strength_ratio": 0.4,
  "unit_end_bearing_kpa": 540,
  "tip_condition": "plugged"
}
```

Warning: Local alpha is capped at 1.0 where Su/sigma_v' falls below 0.25. Check whether the clay is still consolidating.
