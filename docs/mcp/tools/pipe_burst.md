# `pipe_burst`

Prompt:

> What is the unfactored burst pressure of a steel pipe with an outside diameter of 0.32385 m, a wall thickness of 0.0127 m, an SMYS of 448.16 MPa and an SMTS of 530.9 MPa?

Arguments:

```json
{
  "outside_diameter_m": 0.32384999999999997,
  "wall_thickness_m": 0.0127,
  "smys_mpa": 448.16,
  "smts_mpa": 530.9
}
```

Result:

```json
{
  "burst_pressure_mpa": 35.96546938775511,
  "d_over_t": 25.5,
  "form": "thin_wall"
}
```
