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

## Optional pressure check

Give `burst_design_factor` (above 0, at most 1) and `net_internal_pressure_mpa` (p_i − p_e, 0 to 2000 MPa) together to add the check of digitalmodel `api_internal_pressure_check`: (p_i − p_e) ≤ f_d × p_b. The result then adds `burst_design_factor` (echoed, with `burst_design_factor_source` "supplied by the user"), `net_internal_pressure_mpa`, `allowable_pressure_mpa`, `utilisation` and `pass_fail` (PASS at utilisation ≤ 1).

- There is no default factor. The factor depends on the pipe, for example a pipeline or a riser, and the tool does not state that a factor meets a code.
- Either input alone is refused, and the refusal names the missing field.
- Without the pair the result is unchanged.
- A net internal pressure above the burst pressure adds a warning to check that the pressure is in MPa and not bar or psi.

The same pipe with a factor of 0.72 at 25 MPa (250 bar) gives an allowable pressure of 25.895 MPa, a utilisation of 0.965 and PASS. 250 bar typed as 250 MPa gives FAIL and the unit warning.
