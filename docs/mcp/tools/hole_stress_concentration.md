# `hole_stress_concentration`

`hole_stress_concentration` returns the elastic stress concentration factor Kt and the peak tangential stress at the edge of a circular or elliptical hole in an infinite plate under a remote uniaxial stress. The method is the closed-form solution of Inglis (1913) for an elliptical hole, with the circle of Kirsch (1898) as its limit, as implemented by digitalmodel (`structural.stress.hole_stress_concentration`). No design code is cited and the tool gives no pass or fail.

Supply `shape`, `semi_axis_a_mm` (along x; the radius of a circle), `load_angle_deg` (from the a-axis to the load) and `remote_stress_mpa` (tension positive):

- `ellipse` needs `semi_axis_b_mm` (along y). For load normal to the a-axis (`load_angle_deg` 90) Kt = 1 + 2a/b at the ends of the a-axis.
- `circle` takes one radius; `semi_axis_b_mm` is omitted or equal to `semi_axis_a_mm`. Kt = 3 at any load angle and the lowest edge stress is -1 times the remote stress.

Give every measurement as a finite number. Over tools/call, a text that is exactly a plain number ("10") is read as that number; "10 mm", "NaN" and empty text are refused. Each semi-axis must be positive and at most 10,000 mm. The load angle ranges from 0° to 180° and the remote stress from −10,000 to 10,000 MPa.

The edge stress is σt/S = (1 - m² + 2m cos 2β - 2 cos 2(t - β)) / (1 + m² - 2m cos 2t) with m = (a - b)/(a + b), the edge point (a cos t, b sin t) and β the load angle. Kt is the largest value over the edge, referred to the remote gross stress. The result also gives the location of the peak and the lowest edge stress.

The optional `plate_width_mm` (W) must exceed the hole width across the load (w) and be at most 1,000,000 mm. For a circle, w equals the diameter d = 2a at every load angle. For an ellipse, w is the projected width.

For a circle, the [Hong Kong Polytechnic University AAE Virtual Lab](https://www.polyu.edu.hk/aae/AAEVirtualLab/modules/fatigue-crack-growth/stress-concentration.html) gives the Heywood fit `kt_net_finite_width` = 2 + (1 − d/W)³ on the net section and `kt_finite_width` = `kt_net_finite_width` / (1 − d/W) on the remote stress. Multiplying the latter by the remote stress gives `peak_stress_finite_width_mpa`. With W omitted, all three finite-width fields are null. For elliptical holes, this tool leaves all three finite-width fields null. The correction requires a separate analysis.

At d/W = 0.5 and 100 MPa remote tension, the net factor is 2.125. The finite-width factor of 4.25 gives a peak of 425 MPa. The infinite-plate `kt` of 3 gives a peak of 300 MPa. The report pairs each factor on the remote stress with its own peak. It omits the finite-width sentence if a saved reply lacks either value.

Both shapes trigger a narrow-plate warning when W/w < 5. A circle also triggers a warning when d/W > 0.7, beyond the lab's stated agreement with Howland of about 2 %. This screen has not independently verified that comparison. Each warning treats ratios within 1e-9 relative to its limit as equal to the limit. This tolerance leaves the reported ratios and stresses unchanged. Local yielding, fatigue notch sensitivity and holes near other holes or edges are excluded.

Prompt:

> A plate 400 mm wide carries 100 MPa remote tension across an elliptical hole with semi-axes 20 mm and 10 mm, the long axis at 90 degrees to the load. What are Kt and the peak stress at the hole edge?

Arguments:

```json
{
  "shape": "ellipse",
  "semi_axis_a_mm": 20,
  "semi_axis_b_mm": 10,
  "load_angle_deg": 90,
  "remote_stress_mpa": 100,
  "plate_width_mm": 400
}
```

Result:

```json
{
  "kt": 4.999999999999999,
  "kt_min": -1,
  "peak_stress_mpa": 499.9999999999999,
  "max_tensile_stress_mpa": 499.9999999999999,
  "max_compressive_stress_mpa": -100,
  "peak_eccentric_angle_deg": 0,
  "peak_point_x_mm": 20,
  "peak_point_y_mm": 0,
  "peak_polar_angle_deg": 0,
  "hole_width_across_load_mm": 40,
  "width_ratio": 10,
  "kt_finite_width": null,
  "kt_net_finite_width": null,
  "peak_stress_finite_width_mpa": null
}
```
