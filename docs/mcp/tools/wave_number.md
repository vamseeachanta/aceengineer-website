# `wave_number`

`wave_number` solves the linear dispersion relation ω² = g k tanh(k h). Supply `period_s` and `water_depth_m`; optional `gravity_m_s2` defaults to 9.80665. It returns the wave number in rad/m, wavelength, phase speed, h/L, the depth regime and the ratios to the deep- and shallow-water wavelengths. Wave height and current are not included.

Prompt:

> What are the wavelength and phase speed of a 10 s wave in 20 m of water? How far off is the deep-water wavelength at that depth?

Arguments:

```json
{
  "period_s": 10,
  "water_depth_m": 20
}
```

Result:

```json
{
  "wave_number_rad_per_m": 0.05183725263394577,
  "wavelength_m": 121.20984403916933,
  "phase_speed_m_s": 12.120984403916932,
  "angular_frequency_rad_s": 0.6283185307179586,
  "kh": 1.0367450526789155,
  "depth_to_wavelength": 0.16500309985991682,
  "deep_water_wavelength_m": 156.07768226721353,
  "wavelength_to_deep_water_wavelength": 0.7765994617452829,
  "wavelength_to_shallow_water_wavelength": 0.865491001345697,
  "depth_regime": "intermediate"
}
```

Warning: The depth is not deep water (h/L is at most 1/2). Use wavelength_m, not deep_water_wavelength_m.
