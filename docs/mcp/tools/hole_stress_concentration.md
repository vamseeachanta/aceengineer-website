# `hole_stress_concentration`

`hole_stress_concentration` returns the elastic stress concentration factor Kt and the peak tangential stress at the edge of a circular or elliptical hole in an infinite plate under a remote uniaxial stress. The method is the closed-form solution of Inglis (1913) for an elliptical hole, with the circle of Kirsch (1898) as its limit, as implemented by digitalmodel (`structural.stress.hole_stress_concentration`). No design code is cited and the tool gives no pass or fail.

Supply `shape`, `semi_axis_a_mm` (along x; the radius of a circle), `load_angle_deg` (from the a-axis to the load) and `remote_stress_mpa` (tension positive):

- `ellipse` needs `semi_axis_b_mm` (along y). For load normal to the a-axis (`load_angle_deg` 90) Kt = 1 + 2a/b at the ends of the a-axis.
- `circle` takes one radius; `semi_axis_b_mm` is omitted or equal to `semi_axis_a_mm`. Kt = 3 at any load angle and the lowest edge stress is -1 times the remote stress.

The edge stress is σt/S = (1 - m² + 2m cos 2β - 2 cos 2(t - β)) / (1 + m² - 2m cos 2t) with m = (a - b)/(a + b), the edge point (a cos t, b sin t) and β the load angle. Kt is the largest value over the edge, referred to the remote gross stress. The result also gives the location of the peak and the lowest edge stress.

Give `plate_width_mm` (width across the load) to compare the plate with the hole. For a circle of diameter d in a plate of width W the result adds the finite-width fit attributed to Heywood (1952), as given by the Hong Kong Polytechnic University AAE Virtual Lab page "Stress concentration" (item 3, "Finite width"): `kt_net_finite_width` = 2 + (1 - d/W)³ on the net-section stress, `kt_finite_width` = `kt_net_finite_width` / (1 - d/W) on the remote stress, and `peak_stress_finite_width_mpa`. At d/W = 0.5 these are 2.125, 4.25 and 4.25 times the remote stress. `kt` stays the infinite-plate value. That page states agreement within about 2 % of Howland's values up to d/W = 0.7, so a larger d/W is warned; the comparison with Howland's values is not established here. For elliptical holes, this tool leaves all three finite-width fields null. The correction requires a separate analysis. The tool warns when the plate spans fewer than 5 hole widths. Local yielding, fatigue notch sensitivity and holes near other holes or edges are excluded.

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
