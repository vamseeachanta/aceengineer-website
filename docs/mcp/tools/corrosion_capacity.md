# `corrosion_capacity`

`corrosion_capacity` estimates remaining burst capacity for one isolated longitudinal corrosion defect under internal pressure (DNV-RP-F101 Part B). Use this screen only for carbon steel pipe where plastic collapse is expected. Supply `outside_diameter_in`, `wall_thickness_in`, maximum `defect_depth_in` and axial `defect_length_in` in inches, `smts_psi` in psi at room temperature and `pipe_temperature_c`. Above 50 °C also supply `smts_reduction_psi`, the reduction of the tensile strength for the pipe material, which the tool subtracts (DNV-RP-F101, October 2010, 2.6). There is no default. The tool returns unfactored capacity and intact pressure in psi, relative depth d/t and length correction factor Q. It refuses d/t above 0.85 and a strength above grade X80 (90,650 psi; 1.8 of the same edition), and excludes the separate allowable pressure calculation.

Prompt:

> How much burst capacity remains in a steel pipe with a 30 in outside diameter and a 0.375 in wall? A single longitudinal corrosion defect is 0.15 in deep and 8 in long. Use an SMTS of 66,700 psi and a pipe temperature of 20 °C.

Arguments:

```json
{
  "outside_diameter_in": 30,
  "wall_thickness_in": 0.375,
  "defect_depth_in": 0.15,
  "defect_length_in": 8,
  "smts_psi": 66700,
  "pipe_temperature_c": 20
}
```

Result:

```json
{
  "capacity_pressure_psi": 1334.1940092246919,
  "intact_pressure_psi": 1688.607594936709,
  "d_over_t": 0.39999999999999997,
  "Q": 1.6623945246407532,
  "tensile_strength_used_psi": 66700
}
```

Warning: Do not use this pressure if brittle fracture could govern. Check material toughness at the minimum operating temperature.

## Changed on 19 December 2026

The tool did not ask for the temperature and accepted any grade.

| Case: the pipe above | Before | Now |
|---|---|---|
| 20 °C | 1334 psi | 1334 psi |
| 100 °C, strength reduction 4351 psi (30 MPa) | 1334 psi, with a note in the assumptions | 1247 psi; refused without the reduction |
| SMTS 110,200 psi (X100) | 2204 psi | Refused |

Table: `corrosion_capacity` before and after the correction.
