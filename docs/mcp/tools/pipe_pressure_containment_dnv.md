# `pipe_pressure_containment_dnv`

`pipe_pressure_containment_dnv` returns DNV-ST-F101 Section 5 burst resistance p_b(t1) in MPa and MAOP = p_b / (gamma_inc gamma_m gamma_SC) for `safety_class` low, normal or high, as implemented by digitalmodel `dnv_burst_resistance` and `dnv_maop`. Optional `fabrication_tolerance_pct`, `corrosion_allowance_m` and `temperature_derating_mpa` reduce p_b; optional `design_pressure_mpa` adds p_d / MAOP. No external pressure is credited.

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
  "t1_m": 0.01905,
  "f_cb_mpa": 430.08,
  "gamma_sc": 1.138,
  "d_over_t": 17.00262467191601
}
```
