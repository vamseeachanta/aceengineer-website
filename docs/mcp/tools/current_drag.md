# `current_drag`

`current_drag` returns the steady drag in N/m on a circular member normal to the current. Supply `current_speed_m_s`, `diameter_m` and exactly one of `drag_coefficient` and `roughness_ratio` (k/D). For positive flow, the tool derives Cd from roughness using DNV-RP-C205 6.7.1.5 only above a Reynolds number of 1,000,000. At or below that limit, supply `drag_coefficient` for the flow. Zero speed gives zero drag; with `roughness_ratio`, Cd is then null (Re is 0, below the relation's range) and one warning says so. A supplied `drag_coefficient` is reported as given. Density defaults to 1025 kg/m3 and viscosity to 1.19e-6 m2/s.

Prompt:

> A steady current of 1.5 m/s flows across a circular member 1.2 m in diameter with a surface roughness ratio k/D of 0.001. What is the drag per metre, and which drag coefficient was used?

Arguments:

```json
{
  "current_speed_m_s": 1.5,
  "diameter_m": 1.2,
  "roughness_ratio": 0.001
}
```

Result:

```json
{
  "drag_n_per_m": 1176.1875,
  "drag_coefficient": 0.85,
  "drag_coefficient_source": "dnv_rp_c205_roughness",
  "reynolds_number": 1512605.0420168065,
  "water_density_kg_m3": 1025.0
}
```
