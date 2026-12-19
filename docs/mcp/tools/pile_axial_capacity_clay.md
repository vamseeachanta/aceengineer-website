# `pile_axial_capacity_clay`

`pile_axial_capacity_clay` returns the ultimate, unfactored axial capacity in kN of a pile in one clay layer (API RP 2GEO Section 8.1.3 alpha method). Supply `outside_diameter_m`, `embedded_length_m`, `undrained_shear_strength_kpa` and `effective_overburden_kpa`; optional `bearing_capacity_factor` defaults to 9. End bearing uses the gross tip area, so the pile must be closed-ended or fully plugged.

Prompt:

> What is the ultimate axial capacity of a 1 m diameter plugged pile embedded 30 m in clay with an undrained shear strength of 60 kPa and an effective overburden stress of 150 kPa? Split it into shaft friction and end bearing.

Arguments:

```json
{
  "outside_diameter_m": 1,
  "embedded_length_m": 30,
  "undrained_shear_strength_kpa": 60,
  "effective_overburden_kpa": 150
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
  "unit_end_bearing_kpa": 540
}
```
