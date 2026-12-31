# `pipe_corrosion_b31g`

`pipe_corrosion_b31g` returns the failure pressure, the safe pressure and an accept, repair or replace screen of one axial corrosion defect by the original B31G criterion, as stated in ORNL/TM-2019/1192 (2019), sections 2.1 to 2.4, equations 2, 5, 6 and 8. The flow stress is 1.1 × SMYS. With z = L²/(D t), a short flaw (z ≤ 20) uses the Folias factor M = √(1 + 0.8 z) and the parabolic area 2/3 d/t; a long flaw (z > 20) uses 1 − d/t. Supply `od_mm`, `wall_mm`, `depth_pct_wall` (0 to 80 %), `length_mm`, `smys_mpa`, `maop_mpa` and `safety_factor`; the tool supplies no factor. The screen is replace when the defect is 80 % of the wall or deeper or the failure pressure is below MAOP, repair when the safe pressure is below MAOP, and accept otherwise. Modified B31G, defect interaction, axial and bending loads and remaining life are not covered.

Prompt:

> A 323.85 mm pipe with a 9.525 mm wall, SMYS 358.5 MPa and MAOP 9.0 MPa has a corrosion defect 45 % of the wall deep and 150 mm long. With a safety factor of 1.39, what are its failure and safe pressures by the original ASME corrosion criterion?

Arguments:

```json
{
  "od_mm": 323.85,
  "wall_mm": 9.525,
  "depth_pct_wall": 45,
  "length_mm": 150,
  "smys_mpa": 358.5,
  "maop_mpa": 9.0,
  "safety_factor": 1.39
}
```

Result:

```json
{
  "failure_pressure_mpa": 18.34271754553716,
  "safe_pressure_mpa": 13.196199673048318,
  "length_parameter_z": 7.294132235323294,
  "branch": "short flaw",
  "folias_factor": 2.614441773736534,
  "flow_stress_mpa": 394.35,
  "verdict": "accept",
  "safe_pressure_to_maop": 1.4662444081164798
}
```

Check: z = 150² / (323.85 × 9.525) = 7.294; M = 2.614; P_f = 1.1 × 358.5 × 2 × 9.525 / 323.85 × 0.7 / (1 − 0.3 / 2.614) = 18.343 MPa; 18.343 / 1.39 = 13.196 MPa, above MAOP 9.0 MPa, so the screen is accept.
