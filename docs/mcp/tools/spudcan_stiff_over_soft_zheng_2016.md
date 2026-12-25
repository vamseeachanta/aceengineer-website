# `spudcan_stiff_over_soft_zheng_2016`

`spudcan_stiff_over_soft_zheng_2016` gives the peak bearing pressure, the peak load and the peak depth of a jack-up spudcan without a skirt (L/D = 0) in a stiff clay layer over soft clay, from the empirical fit of Zheng, Hossain and Wang (2016): q_peak / s_ub = 6.35 + 5 [(s_ub/s_ut)^-1 (t/D)^0.75 (1 + kD/s_ub)^0.5]^0.77 and d_peak / D = 1.3 (s_ub/s_ut)^1.5 (t/D) (1 + kD/s_ub)^0.5, with q_peak at least q_u0 when the caller supplies it. The paper itself is not read; the equations come from two open restatements that agree term by term, Lee et al. (2022), Ocean Engineering 266, 112657, Eqs. 2 and 3, and J. Mar. Sci. Eng. 2025, 13, 1344, Eqs. 2 and 3. The calibration range is s_ub/s_ut 0.25 to 0.8, t/D 0.25 to 2.5 and kD/s_ub 0 to 3.0; outside it the tool warns. It is a port of digitalmodel `geotechnical.spudcan_zheng_2016.zheng_2016_peak_screen`, part of digitalmodel issue 7713. Not established: whether q_peak is net or gross of overburden, the datum of d_peak, and the ISO 19905-1:2016 punching form. No safety factor is applied; the result is not an installation acceptance. The inputs below are the geometry of Lee et al. (2022) Table 2, test T1.

Prompt:

> A jack-up spudcan of 12 m diameter without a skirt rests on a 12 m thick stiff clay layer of 36 kPa undrained shear strength over soft clay of 14 kPa at the interface, uniform with depth. What is the peak bearing pressure of the stiff-over-soft clay fit, and at what depth does it occur?

Arguments:

```json
{
  "diameter_m": 12,
  "crust_thickness_m": 12,
  "su_crust_kpa": 36,
  "su_soft_kpa": 14
}
```

Result:

```json
{
  "q_peak_kpa": 233.75462899347792,
  "q_peak_fit_kpa": 233.75462899347792,
  "q_peak_over_su_soft": 16.696759213819853,
  "d_peak_m": 3.7832313577380967,
  "d_peak_over_d": 0.31526927981150804,
  "peak_in_crust": true,
  "peak_force_kn": 26437.025706786644,
  "su_ratio": 0.3888888888888889,
  "thickness_ratio": 1,
  "gradient_ratio": 0,
  "in_calibration_range": true,
  "lower_bound_status": "not applied: q_u0_kpa not supplied",
  "q_u0_kpa": null,
  "not_established": [
    "net or gross basis of q_peak (not stated in either restatement)",
    "d_peak datum beyond 'penetration depth of the widest cross-section' (JMSE 2025)",
    "q_int and N_cd expressions (Lee et al. 2022 only, one source)",
    "ISO 19905-1:2016 punching form (two restatements not reconciled)"
  ]
}
```

The fitted peak bearing pressure is 233.755 kPa, 16.697 times the soft-clay strength, which is 26,437.026 kN on the 12 m spudcan, at 3.783 m (0.315 D) inside the 12 m stiff layer. The inputs (s_ub/s_ut 0.389, t/D 1, kD/s_ub 0) are inside the calibration range. Lee et al. (2022) report a measured T1 peak for this geometry; the digitalmodel comparison of the fit with 22 published centrifuge tests gives ratios of 0.656 to 1.198 and validates neither.
