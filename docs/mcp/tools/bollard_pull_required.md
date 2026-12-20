# `bollard_pull_required`

`bollard_pull_required` returns the continuous bollard pull in tonnes-force (tf) that holds a stationary tow against head wind, current and wave drift (DNV-RP-H103, 2011). Supply `wind_parts` (area, shape and height coefficients), wind and current speed, `bow_area_m2`, `drag_coefficient`, `beam_m`, `hs_m`, `reflection_coefficient` and `tug_efficiency`. It does not give towing speed or towline strength.

Prompt:

> What continuous bollard pull holds a 24 m wide barge with a raked bow (reflection coefficient 0.67) in 18 m/s head wind, 1.3 m/s current and Hs of 2.4 m? Wind areas are 72 m² (Cs 1.0, Ch 1.0) and 36 m² (Cs 1.5, Ch 1.1). The submerged frontal area is 60 m² with a drag coefficient of 0.8, and the tug efficiency is 0.8. Use g = 9.81 m/s².

Arguments:

```json
{
  "wind_parts": [{"area_m2": 72, "shape_coefficient": 1, "height_coefficient": 1}, {"area_m2": 36, "shape_coefficient": 1.5, "height_coefficient": 1.1}],
  "wind_speed_m_s": 18,
  "current_speed_m_s": 1.3,
  "bow_area_m2": 60,
  "drag_coefficient": 0.8,
  "beam_m": 24,
  "hs_m": 2.4,
  "reflection_coefficient": 0.67,
  "tug_efficiency": 0.8,
  "gravity_m_s2": 9.81
}
```

Local gravity sets the wave drift. [Standard gravity](https://physics.nist.gov/cgi-bin/cuu/Value?gn=) fixes the conversion at 9806.65 N per tonne-force.

Result:

```json
{
  "wind_force_tf": 2.6481924000550645,
  "current_force_tf": 4.23936818383444,
  "wave_drift_force_tf": 7.953632872387616,
  "tow_force_tf": 14.84119345627712,
  "required_bollard_pull_tf": 18.5514918203464
}
```
