# `pipe_collapse`

Units: the water depth is read in m. Depths from 1 m are ordinary. For 1 to 4 m, the reply states in `assumptions` when the same number in km would not pass.

`pipe_collapse` returns unfactored external collapse pressure in MPa using API RP 1111 Equation (10) as implemented by digitalmodel. Supply `outside_diameter_m` and `wall_thickness_m` in metres, `smys_mpa` and `youngs_modulus_mpa` in MPa and dimensionless `poisson_ratio`. The result includes yield and elastic collapse pressures and D/t. It excludes ovality. An optional collapse check at a water depth is described below.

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

## Optional collapse check

Give `manufacturing` (`seamless`, `ERW` or `DSAW`) and `water_depth_m` (0 to 4000 m) together to add the check of digitalmodel `api_external_collapse_check`: p_water ≤ f_o × p_c, with no ovality. The result then adds `manufacturing`, `collapse_factor` (0.7 for seamless or ERW and 0.6 for DSAW, as set in digitalmodel), `water_depth_m`, `water_pressure_mpa` (1025 kg/m3 × 9.81 m/s2 × depth), `allowable_pressure_mpa`, `utilisation` and `pass_fail` (PASS at utilisation ≤ 1).

- There is no default. Either input alone is refused, and the refusal names the missing field.
- The engine check fixes E = 207000 MPa and ν = 0.3. The check is refused when `youngs_modulus_mpa` or `poisson_ratio` differs from those values. The collapse pressure alone is still available with any E and ν.
- Without the pair the result is unchanged.

A 219.1 × 12.7 mm X65 seamless pipe (SMYS 448.16 MPa) at 1500 m gives a water pressure of 15.083 MPa, an allowable pressure of 31.372 MPa, a utilisation of 0.481 and PASS. The same pipe made by DSAW at 3200 m gives a utilisation of 1.197 and FAIL.
