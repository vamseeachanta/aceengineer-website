# `pipe_combined_loading`

Units: the effective tension is read in kN. When a nonzero tension below 0.2 % of yield tension would fail the check if read in MN, a passing verdict becomes `CHECK_UNITS`. Keep the actual tension in kN even when small. Replacing it with zero can turn a failure into a pass.

`pipe_combined_loading` checks net internal pressure with effective tension under API RP 1111 (2009) Section 4.3.1.2, Equation (8). Supply `outside_diameter_m`, `wall_thickness_m`, `smys_mpa`, `smts_mpa`, `internal_pressure_mpa`, `external_pressure_mpa`, `effective_tension_kn` and `load_condition` (`operational` 0.90, `extreme` 0.96, `hydrotest` 0.96). The equation has no bending term, so bending is not an input. Net external pressure is refused. The burst and tension limits of Sections 4.3.1 and 4.3.1.1 are separate checks.

Pressure in ksi: when `internal_pressure_mpa` is at most 15 MPa and uses less than 20 % of the limit, the reply asks whether it is in ksi and gives the utilisation for both readings.

Prompt:

> Check a pipe for combined internal pressure and tension under operational loads. It has an outside diameter of 0.32385 m, a wall of 0.0127 m, SMYS of 448.16 MPa and SMTS of 530.9 MPa. The internal pressure is 20 MPa, the external pressure is 0 MPa and the effective tension is 500 kN.

Arguments:

```json
{
  "outside_diameter_m": 0.32385,
  "wall_thickness_m": 0.0127,
  "smys_mpa": 448.16,
  "smts_mpa": 530.9,
  "internal_pressure_mpa": 20,
  "external_pressure_mpa": 0,
  "effective_tension_kn": 500,
  "load_condition": "operational"
}
```

Result:

```json
{
  "pass_fail": "PASS",
  "utilisation": 0.6258934238571567,
  "combined_load_ratio": 0.5633040814714411,
  "combined_load_limit": 0.9,
  "pressure_ratio": 0.5560889469945095,
  "tension_ratio": 0.0898697459266545,
  "burst_pressure_mpa": 35.9654693877551,
  "yield_tension_kn": 5563.607583892198
}
```
