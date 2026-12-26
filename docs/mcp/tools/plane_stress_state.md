# `plane_stress_state`

`plane_stress_state` gives the stress state at a point in plane stress from the normal stresses σx and σy and the in-plane shear τxy. It returns the stresses on an element turned counter-clockwise by a given angle (Lord et al., Strength of Materials, Engineering LibreTexts, Sec. 12.2), the Mohr's circle centre c = (σx + σy)/2 and radius R = √(((σx - σy)/2)² + τxy²), the principal stresses σ1,2 = c ± R and the direction of σ1, θp = ½ atan2(2τxy, σx - σy) (Sec. 12.3 and 12.4), the largest in-plane shear R, and, with the third principal stress zero, the largest shear overall max(|σ1 - σ2|, |σ1|, |σ2|)/2 (Sec. 12.5). It also gives the Tresca equivalent stress (twice the largest shear overall) and the von Mises equivalent stress. When an allowable stress is given, the von Mises and Tresca utilisations are the equivalent stress over it. It is a port of digitalmodel `structural.stress.plane_stress.plane_stress_state`, from aceengineer-website issue 649. No code allowable is held: the allowable, with its source and safety factor, comes from the caller, and no pass or fail is given. Plane stress does not hold for thick walls, where the radial stress is not small. The inputs below are invented and chosen for hand arithmetic.

Prompt:

> At a point in a steel plate, σx is 80 MPa, σy is 20 MPa and τxy is 40 MPa. What are the principal stresses, their direction, the largest shear and the von Mises stress, the stresses on the element turned 30 degrees, and the utilisation against an allowable of 250 MPa?

Arguments:

```json
{
  "sigma_x_mpa": 80,
  "sigma_y_mpa": 20,
  "tau_xy_mpa": 40,
  "element_angle_deg": 30,
  "allowable_mpa": 250
}
```

Result:

```json
{
  "sigma_x_mpa": 80,
  "sigma_y_mpa": 20,
  "tau_xy_mpa": 40,
  "element_angle_deg": 30,
  "sigma_x_turned_mpa": 99.64101615137754,
  "sigma_y_turned_mpa": 0.3589838486224579,
  "tau_turned_mpa": -5.980762113533153,
  "mohr_centre_mpa": 50,
  "mohr_radius_mpa": 50,
  "sigma_1_mpa": 100,
  "sigma_2_mpa": 0,
  "principal_angle_deg": 26.56505117707799,
  "max_in_plane_shear_mpa": 50,
  "max_shear_overall_mpa": 50,
  "von_mises_mpa": 100,
  "tresca_mpa": 100,
  "allowable_mpa": 250,
  "von_mises_utilisation": 0.4,
  "tresca_utilisation": 0.4
}
```

Warning: Plane stress assumes the through-thickness stress is small: it does not hold for thick walls, where the radial stress must be included.

The Mohr's circle centre is (80 + 20)/2 = 50 MPa and its radius √(30² + 40²) = 50 MPa, so the principal stresses are 100 MPa and 0. σ1 acts on the plane turned ½ atan2(80, 60) = 26.565° counter-clockwise from x. The largest in-plane shear is 50 MPa; with σ2 = 0 the largest shear overall is also 50 MPa, so Tresca is 100 MPa, and von Mises is √(100² - 100 × 0 + 0²) = 100 MPa. On the element turned 30°: σx' = 50 + 30 cos 60° + 40 sin 60° = 99.641 MPa, σy' = 50 - 30 cos 60° - 40 sin 60° = 0.359 MPa and τx'y' = -30 sin 60° + 40 cos 60° = -5.981 MPa. Against 250 MPa both utilisations are 100/250 = 0.4. That is a ratio, not a verdict.
