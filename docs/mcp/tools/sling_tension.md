# `sling_tension`

`sling_tension` resolves a centered static load on two identical sling legs. Supply the total downward force `load_kn` in kN and each leg's angle `angle_from_vertical_deg` in degrees, from 0 up to but excluding 90. The result gives tension and upward force per leg and the signed left and right horizontal forces on the load in kN. It excludes dynamics and sling capacity checks. The reply states the angle used from vertical and from horizontal. Above 45 degrees from vertical it asks whether the angle is from horizontal and gives the tension for both.

Prompt:

> Two identical sling legs carry a centered 100 kN load at rest. Each leg is at 0 degrees from vertical. What is the tension in each leg?

Arguments:

```json
{
  "load_kn": 100,
  "angle_from_vertical_deg": 0
}
```

Result:

```json
{
  "tension_per_leg_kn": 50.0,
  "vertical_force_per_leg_kn": 50.0,
  "left_horizontal_force_kn": -0.0,
  "right_horizontal_force_kn": 0.0
}
```
