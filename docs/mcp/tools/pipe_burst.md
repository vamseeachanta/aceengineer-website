# `pipe_burst`

Pressure in ksi: when `net_internal_pressure_mpa` is at most 15 MPa and uses less than 20 % of the limit, the reply asks whether it is in ksi and gives the utilisation for both readings.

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

Give `burst_design_factor` (f_d, above 0, at most 1), `net_internal_pressure_mpa` (p_i − p_e, 0 to 2000 MPa) and `pressure_type` together to add the check of API RP 1111 (2009) Section 4.3.1, Equations (1) to (3), from digitalmodel `api_internal_pressure_check`. The limit depends on which pressure is entered:

| `pressure_type` | Limit on p_i − p_e |
|---|---|
| `hydrostatic_test` | f_d × p_b |
| `design_pressure` | 0.80 × f_d × p_b |
| `incidental_pressure` (overpressure) | 0.90 × f_d × p_b |

Table: pressure limits by type. The weld joint factor and the temperature derating factor are taken as 1.0.

The result adds the three limits, `allowable_pressure_mpa` for the type entered, `utilisation` and `pass_fail` (PASS at utilisation ≤ 1).

- There is no default factor. The 2009 edition gives 0.90 for pipelines and 0.75 for pipeline risers. Enter f_d alone: a factor that already contains the 0.80, such as 0.72, would count it twice.
- There is no default pressure type. One or two of the three inputs are refused, and the refusal names what is missing.
- Without the three inputs the result holds the burst pressure only.
- A net internal pressure above the burst pressure adds a warning to check that the pressure is in MPa and not bar or psi.

## Changed on 19 December 2026

The tool applied the factor to whatever pressure was entered. That is the limit for the hydrostatic test pressure and is 25 % too high for a design pressure.

| Case: the pipe above, f_d = 0.90, 28 MPa | Before | Now |
|---|---|---|
| Design pressure | Allowable 32.37 MPa, PASS | Allowable 25.90 MPa, utilisation 1.08, FAIL |
| Hydrostatic test pressure | Allowable 32.37 MPa, PASS | Unchanged |

Table: `pipe_burst` pressure check before and after the correction. The burst pressure is unchanged at 35.97 MPa.
