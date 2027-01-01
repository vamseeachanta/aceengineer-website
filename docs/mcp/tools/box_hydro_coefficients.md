# `box_hydro_coefficients`

`box_hydro_coefficients` returns the hydrodynamic coefficients of a subsea structure (mudmat, small frame, spool support) idealised as a box of length L (x), width W (y) and height H (z), for a lowering or splash-zone analysis.

- **Drag.** For the x and y faces, CDS = T1(L/D) with D the square root of the face area; the area of the x face is W H. For the z face, CDS = T2(B/H) on the area L W (1 - p/100). Cd_deep = CDS and Cd_splash = max(3 CDS, 2.5).
- **Added mass in direction i.** With a <= b the face dimensions normal to i and c the dimension along i: A = [1 + sqrt((1 - λ²)/(2 (1 + λ²)))] ρ CA (π/4) a² b, where CA = T3(b/a) and λ = sqrt(a b)/(c + sqrt(a b)). In z only, the perforation reduction of DNV-RP-H103 (April 2011) applies. Ca is A over the displaced mass.
- **Added inertia.** The added inertia uses a polynomial fit from a legacy workbook. Its published source is not established.
- **Mass inertia.** `i_centre_*` is an assumed centroidal inertia: the uniform-box value W_air (d_j² + d_k²)/12, taken about axes through the CoG. It describes the geometric box centre only when the CoG is there. `i_bottom_*` is the workbook estimate: the workbook adds to `i_centre_*` the mass times the squared perpendicular distance from the CoG to each axis through the bottom-face centre. The CoG coordinates relative to that centre are (xg, yg, zg + H/2).

The CoG must lie inside or on the box. The displaced mass cannot exceed 1.025 L W H tonnes. The tool refuses a negative rotational coefficient. It treats ratios within 1e-9 relative of the default 1.6 threshold as at the threshold and applies the same tolerance at 5%, 34% and 50% perforation.

The tool interpolates the tables linearly. A ratio outside a table is refused, never clipped. The sea-water density is fixed at 1.025 te/m³. The DNV-RP-H103 section numbers are TO CONFIRM against the edition on the project basis. The branch threshold of the rotational fit is an input, default 1.6, because the workbook formula tests 1.6 although its label reads 1/6. The inputs below are golden case 1 of digitalmodel #7737, synthetic values.

Prompt:

> A mudmat idealised as a 6 m by 4 m by 0.5 m box weighs 6 te in air and 5.2 te submerged. Its horizontal face has 0 percent perforation, and its centre of gravity is at x 0 m and y 0 m from the plan centre, 0.25 m above mid-height. Give its drag areas and coefficients, added masses, the assumed centroidal mass inertias and the workbook estimates about the bottom-face centre.

Arguments:

```json
{
  "weight_air_te": 6,
  "weight_water_te": 5.2,
  "length_m": 6,
  "width_m": 4,
  "height_m": 0.5,
  "perforation_pct": 0,
  "xg_m": 0,
  "yg_m": 0,
  "zg_m": 0.25
}
```

Result:

```json
{
  "ad_x_m2": 2,
  "cds_x": 0.95,
  "ad_y_m2": 3,
  "cds_y": 0.8885640646055102,
  "ad_z_m2": 24,
  "cds_z": 1.165,
  "cd_splash_x": 2.8499999999999996,
  "cd_splash_y": 2.6656921938165308,
  "cd_splash_z": 3.495,
  "ca_plate_x": 0.934,
  "lambda_x": 0.1907435698305462,
  "added_mass_x_te": 1.2645706476761793,
  "ca_x": 1.5807133095952246,
  "added_inertia_x_te_m2": 1.083333333333333,
  "carot_x": 0.5889049708807096,
  "ca_plate_y": 0.9471070707070707,
  "lambda_y": 0.30216947925196225,
  "added_mass_y_te": 1.8816246496212417,
  "ca_y": 2.3520308120265527,
  "added_inertia_y_te_m2": 2.416666666666666,
  "carot_y": 0.2514727931455867,
  "ca_plate_z": 0.69,
  "lambda_z": 0.907389905567024,
  "added_mass_z_te": 65.06172035169753,
  "ca_z": 81.32715043962193,
  "added_inertia_z_te_m2": 3.4666666666666663,
  "carot_z": 4.545145043026393,
  "i_centre_x_te_m2": 8.125,
  "i_bottom_x_te_m2": 9.625,
  "i_centre_y_te_m2": 18.125,
  "i_bottom_y_te_m2": 19.625,
  "i_centre_z_te_m2": 26,
  "i_bottom_z_te_m2": 26,
  "rotation_branch_ratio": 1.6
}
```

The z face has an area of 6 x 4 = 24 m² and a plan ratio of B/H = 6/4 = 1.5. Its CDS is 1.16 + (1.20 - 1.16) x 0.5/4 = 1.165, so Cd_splash = 3 x 1.165 = 3.495.

The CoG is 0.5 m above the bottom face. The shift adds 6 × 0.5² = 1.5 te·m² to each horizontal centroidal inertia, giving 9.625 and 19.625 te·m² about the bottom-face axes. The vertical axis is unchanged.

For heave, a = 4 m, b = 6 m and b/a = 1.5, so CA = 0.690. The reference added mass is A0 = 1.025 x 0.690 x π/4 x 4² x 6 = 53.33 te. With λ = sqrt(24)/(0.5 + sqrt(24)) = 0.907, the added mass is A_z = 65.062 te. The displaced mass is 0.8 te, so Ca_z = 81.327. All values agree with the workbook golden case to 1e-6.
