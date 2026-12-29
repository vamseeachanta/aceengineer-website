# `spudcan_stiff_over_soft_zheng_2016`

This tool estimates the peak net bearing pressure, net resistance and peak depth of a jack-up spudcan without a skirt in stiff clay over soft clay. It uses [Zheng, Hossain and Wang (2016), Eqs. 3–5](https://api.research-repository.uwa.edu.au/ws/files/18094301/Zheng_et_al_2016_Prediction_of_spudcan_penetration_resistance_profile_in_stiff_over_soft_clays.pdf). The depth and pressure limits also appear in [Lee et al. (2022), Eqs. 2–3](https://api.research-repository.uwa.edu.au/ws/files/245732991/Full_Text_AAM_Mitigation_of_punch_through.pdf). The [2025 JMSE restatement, Eqs. 2–3](https://doi.org/10.3390/jmse13071344) omits both limits.

- The fitted pressure is `q_fit / s_ub = 6.35 + 5 [(s_ub/s_ut)^-1 (t/D)^0.75 (1 + kD/s_ub)^0.5]^0.77`. If supplied, the net surface resistance `q_u0` sets a lower bound on `q_peak`. The bearing factor is `q_peak / s_ub`.
- Net resistance is `q_peak × πD²/4`. For total reaction add soil buoyancy, the submerged soil unit weight times the embedded volume.
- The depth of the widest section below mudline is `d_peak = min(t, 1.3 (s_ub/s_ut)^1.5 t (1 + kD/s_ub)^0.5)`. At the layer interface `peak_in_crust` is false.

The tool warns outside the calibration ranges of s_ub/s_ut from 0.25 to 0.8, t/D from 0.25 to 2.5 and kD/s_ub from 0 to 3. The fit applies to clay sensitivity around 2.8. This screen applies no safety factor and does not establish installation acceptance or implement the ISO 19905-1:2016 punching method. It adapts digitalmodel `geotechnical.spudcan_zheng_2016.zheng_2016_peak_screen`. The example uses the geometry of Lee et al. (2022) Table 2, test T1.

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
    "q_int and N_cd expressions (Lee et al. 2022 only, one source)",
    "ISO 19905-1:2016 punching form (two restatements not reconciled)"
  ]
}
```

The fitted net peak bearing pressure is 233.755 kPa, 16.697 times the soft-clay strength, giving a net resistance of 26,437.026 kN on the 12 m spudcan, at 3.783 m (0.315 D) inside the 12 m stiff layer. The inputs (s_ub/s_ut 0.389, t/D 1, kD/s_ub 0) are inside the calibration range. Lee et al. (2022) report a measured T1 peak for this geometry; the digitalmodel comparison of the fit with 22 published centrifuge tests gives ratios of 0.656 to 1.198 and validates neither.
