# `pipe_pressure_containment_dnv`

`pipe_pressure_containment_dnv` returns DNV-OS-F101 (October 2013) Section 5 burst resistance p_b(t1) in MPa and MAOP = p_b / (gamma_inc gamma_m gamma_SC) for `safety_class` low, normal or high, as implemented by digitalmodel `dnv_burst_resistance` and `dnv_maop`. The later DNV-ST-F101 was not checked. Optional `fabrication_tolerance_pct`, `corrosion_allowance_m` and `temperature_derating_mpa` reduce p_b; optional `design_pressure_mpa` adds p_d / MAOP. In the low class the system pressure test governs, so gamma_SC is multiplied by 1.03 (`resistance_factor` 1.07738, `governing_limit` `system_pressure_test`). No external pressure is credited.

Pressure in ksi: when `design_pressure_mpa` is at most 15 MPa and uses less than 20 % of the limit, the reply asks whether it is in ksi and gives the utilisation for both readings.

Prompt:

> A steel pipe has an outside diameter of 0.3239 m and a nominal wall thickness of 0.01905 m, with an SMYS of 448 MPa and an SMTS of 531 MPa. What are the DNV burst resistance and the MAOP in the normal safety class, with no tolerance or corrosion deductions?

Arguments:

```json
{
  "outside_diameter_m": 0.3239,
  "wall_thickness_m": 0.01905,
  "smys_mpa": 448,
  "smts_mpa": 531,
  "safety_class": "normal"
}
```

Result:

```json
{
  "burst_resistance_mpa": 62.06651942761443,
  "maop_mpa": 43.11462410832015,
  "resistance_factor": 1.138,
  "t1_m": 0.01905,
  "f_cb_mpa": 430.08,
  "gamma_sc": 1.138,
  "governing_limit": "pressure_containment",
  "d_over_t": 17.00262467191601
}
```

## Changed on 19 December 2026

The system pressure test was left out of the low safety class (DNV-OS-F101, October 2013, Table 5-3 note 2). The normal and high classes are unchanged.

| Case | MAOP before | MAOP now |
|---|---|---|
| 0.3239 m x 0.01905 m, 448/531 MPa, 12.5 % tolerance, 3 mm corrosion, low | 33.07 MPa | 32.11 MPa |
| 0.5 m x 0.02 m, 450/500 MPa, low | 30.35 MPa | 29.47 MPa |
| Example above, normal | 43.11 MPa | 43.11 MPa |

Table: `pipe_pressure_containment_dnv` before and after the correction.

Note 3 of the same table allows a material strength factor of 1.00 for the test itself. The tool does not credit it.
