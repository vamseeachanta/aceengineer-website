# `pipe_collapse`

`pipe_collapse` returns unfactored external collapse pressure in MPa using API RP 1111 Equation (10) as implemented by digitalmodel. Supply `outside_diameter_m` and `wall_thickness_m` in metres, `smys_mpa` and `youngs_modulus_mpa` in MPa and dimensionless `poisson_ratio`. The result includes yield and elastic collapse pressures and D/t. It excludes ovality, design factors and allowable pressure checks.

Prompt:

> What is the unfactored collapse pressure of a circular steel pipe with an outside diameter of 0.32385 m and a wall thickness of 0.0127 m? Use an SMYS of 448.16 MPa, a Young's modulus of 207000 MPa and a Poisson's ratio of 0.3.

Arguments:

```json
{
  "outside_diameter_m": 0.32384999999999997,
  "wall_thickness_m": 0.0127,
  "smys_mpa": 448.16,
  "youngs_modulus_mpa": 207000,
  "poisson_ratio": 0.3
}
```

Result:

```json
{
  "collapse_pressure_mpa": 21.628178005671646,
  "yield_pressure_mpa": 35.149803921568626,
  "elastic_collapse_pressure_mpa": 27.437112721053285,
  "d_over_t": 25.5
}
```
