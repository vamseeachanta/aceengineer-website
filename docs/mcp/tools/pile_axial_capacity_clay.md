# `pile_axial_capacity_clay`

`pile_axial_capacity_clay` returns the ultimate, unfactored axial capacity in kN of a pile in one clay layer (API RP 2GEO Section 8.1.3 alpha method, with the tip resistance of Section 8.1.2). Supply `outside_diameter_m`, `embedded_length_m`, `undrained_shear_strength_kpa` and `effective_overburden_kpa`; optional `bearing_capacity_factor` defaults to 9. Give exactly one of these, because neither has a default:

- `wall_thickness_m` for an open-ended pile. The tip resistance is the lesser of the plugged value (gross tip area) and the unplugged value (wall annulus plus internal shaft friction).
- `tip_condition`: `closed` for a closed-ended pile, `plugged` for an open-ended pile shown to plug, or `open_lower_bound` for an open-ended pile whose wall is not known. The last gives the lowest tip resistance for any wall.

The result field `tip_condition` states the basis of `end_bearing_kn`.

Prompt:

> What is the ultimate axial capacity of a 1 m diameter open-ended pile with a 0.025 m wall, embedded 30 m in clay with an undrained shear strength of 60 kPa and an effective overburden stress of 150 kPa? Split it into shaft friction and end bearing.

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
  "total_capacity_kn": 4894.679727842867,
  "shaft_friction_kn": 4470.564719608245,
  "end_bearing_kn": 424.11500823462205,
  "alpha": 0.7905694150420948,
  "unit_shaft_friction_kpa": 47.43416490252569,
  "strength_ratio": 0.4,
  "unit_end_bearing_kpa": 540,
  "tip_condition": "plugged"
}
```
