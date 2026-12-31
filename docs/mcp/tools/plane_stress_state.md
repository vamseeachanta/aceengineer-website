# `plane_stress_state`

For the example below, the principal stresses are 100 and 0 MPa, with the larger stress acting at 26.565° counter-clockwise from x. Both shear maxima are 50 MPa. The von Mises and Tresca stresses are both 100 MPa, giving a utilisation of 0.4 against the supplied 250 MPa allowable.

## Inputs and limits

Supply three finite JSON numbers in MPa, each from −10000 to 10000; the server also reads a plain number sent as text, such as "20", and lists it under `_meta` `com.aceengineer/text_read_as_values`. The normal stresses `sigma_x_mpa` and `sigma_y_mpa` are positive in tension. The signed shear is `tau_xy_mpa`. The optional counter-clockwise turn `element_angle_deg` ranges from −360 to 360 degrees. The optional `allowable_mpa` must be positive and at most 10000 MPa. Omit unused fields. An omitted turn leaves the turned stresses null, and an omitted allowable leaves both utilisations null. The tool refuses inputs that produce a non-finite result.

Use this screen at a point where through-thickness stresses are negligible. Thick walls with significant radial stress require a different model. The caller supplies the allowable, its source and the safety factor. The tool reports ratios and gives no pass or fail.

## Method

[Lord et al., Strength of Materials, Chapter 12](https://eng.libretexts.org/Bookshelves/Mechanical_Engineering/Strength_of_Materials/12%3A_Stress_Transformation) gives the stress transformation (Sec. 12.2), principal directions and Mohr's circle (Secs. 12.3–12.4), and absolute maximum shear (Sec. 12.5). The centre is c = (σx + σy)/2 and the radius is R = √(((σx − σy)/2)² + τxy²). The principal stresses are c ± R. The direction of σ1 is ½ atan2(2τxy, σx − σy). Only when R = 0 does every direction qualify. The tool then reports 0° and a warning.

When subtracting nearly equal magnitudes would lose the small principal stress, the tool divides the exact determinant σx σy − τxy² of the supplied binary numbers by the larger principal in magnitude. A zero determinant gives one zero principal and equal shear maxima. Decimal inputs are rounded to binary before this check.

The largest in-plane shear is R. With the third principal stress zero, the largest overall shear is max(|σ1 − σ2|, |σ1|, |σ2|)/2. The [digitalmodel implementation](https://github.com/vamseeachanta/digitalmodel/blob/8a4db1c47dfc515dad0965274d57651b9335ff9b/src/digitalmodel/structural/stress/plane_stress.py) adds two equivalent stresses beyond Chapter 12. Tresca is twice the largest overall shear. Von Mises is √(σ1² − σ1 σ2 + σ2²).

## Worked example

These inputs are invented for a hand calculation.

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

The centre is (80 + 20)/2 = 50 MPa and the radius is √(30² + 40²) = 50 MPa. Thus σ1 = 100 MPa and σ2 = 0, with σ1 acting at ½ atan2(80, 60) = 26.565°. Both maximum shears are 50 MPa. Tresca is 2 × 50 = 100 MPa and von Mises is √(100² − 100 × 0 + 0²) = 100 MPa. Both utilisation ratios are 100/250 = 0.4.

For the 30° turn, the transformation uses twice the angle.

- σx′ = 50 + 30 cos 60° + 40 sin 60° = 99.641 MPa
- σy′ = 50 − 30 cos 60° − 40 sin 60° = 0.359 MPa
- τx′y′ = −30 sin 60° + 40 cos 60° = −5.981 MPa

## Continual improvement

Check future engine revisions against the zero determinant and the nearest representable shear on either side. Compare the warnings as well as the stresses.
