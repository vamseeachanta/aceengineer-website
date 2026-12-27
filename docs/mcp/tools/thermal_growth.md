# `thermal_growth`

`thermal_growth` returns free growth L α ΔT in m and mm and the thermal strain for an unrestrained `length_m`, a constant `expansion_coefficient_per_c` (1/°C) and a signed `temperature_change_c`. Cooling shortens a positive length only when α is positive. No restraint or friction is included.

Prompt:

> How much does an unrestrained 1000 m length grow when its temperature rises by 50 °C, with a thermal expansion coefficient of 0.000012 per °C?

Arguments:

```json
{
  "length_m": 1000,
  "expansion_coefficient_per_c": 0.000012,
  "temperature_change_c": 50
}
```

Result:

```json
{
  "free_growth_m": 0.6,
  "free_growth_mm": 600,
  "thermal_strain": 0.0006000000000000001
}
```
