# `corrosion_capacity`

`corrosion_capacity` estimates remaining burst capacity for one isolated longitudinal corrosion defect under internal pressure (DNV-RP-F101 Part B). Supply `outside_diameter_in`, `wall_thickness_in`, maximum `defect_depth_in` and axial `defect_length_in` in inches, plus `smts_psi` in psi. The tool returns unfactored capacity and intact pressure in psi, relative depth d/t and length correction factor Q. It refuses d/t above 0.85 and excludes the separate allowable pressure calculation.

Prompt:

> How much burst capacity remains in a steel pipe with a 30 in outside diameter and a 0.375 in wall? A single longitudinal corrosion defect is 0.15 in deep and 8 in long. Use an SMTS of 66,700 psi.

Arguments:

```json
{
  "outside_diameter_in": 30,
  "wall_thickness_in": 0.375,
  "defect_depth_in": 0.15,
  "defect_length_in": 8,
  "smts_psi": 66700
}
```

Result:

```json
{
  "capacity_pressure_psi": 1334.1940092246919,
  "intact_pressure_psi": 1688.607594936709,
  "d_over_t": 0.39999999999999997,
  "Q": 1.6623945246407532
}
```
