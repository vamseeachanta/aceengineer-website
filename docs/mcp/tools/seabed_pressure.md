# `seabed_pressure`

`seabed_pressure` returns p = p_surface + ρ g h in Pa, MPa, bar and psi and the column rise ρ g h for `density_kg_m3`, vertical `height_m`, `gravity_m_s2` and `surface_pressure_pa`, all SI. The result is absolute only when the surface pressure is absolute.

Prompt:

> What is the absolute pressure at the bottom of a 75 m column of fluid with a density of 1000 kg/m³? Use g = 10 m/s² and a surface pressure of 120000 Pa, and give the answer in MPa, bar and psi.

Arguments:

```json
{
  "density_kg_m3": 1000,
  "height_m": 75,
  "gravity_m_s2": 10,
  "surface_pressure_pa": 120000
}
```

Result:

```json
{
  "seabed_pressure_pa": 870000,
  "seabed_pressure_mpa": 0.87,
  "seabed_pressure_bar": 8.7,
  "seabed_pressure_psi": 126.18283182528204,
  "column_pressure_rise_pa": 750000
}
```
