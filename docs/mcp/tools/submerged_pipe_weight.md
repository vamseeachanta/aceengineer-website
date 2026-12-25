# `submerged_pipe_weight`

`submerged_pipe_weight` takes the steel outside diameter and returns net downward weight in N/m, the coated diameter for hydrodynamic loads and masses per metre. A negative weight indicates buoyancy. Use zero contents density only for an explicitly empty pipe.

Prompt:

> What does an empty pipe weigh in water? The steel outside diameter is 0.32385 m and the wall is 0.0127 m, with a 0.04 m coating. Use densities of 7850 kg/m³ for steel, 2400 kg/m³ for the coating, 0 kg/m³ for the contents and 1025 kg/m³ for seawater.

Arguments:

```json
{
  "outside_diameter_m": 0.32385,
  "wall_thickness_m": 0.0127,
  "steel_density_kg_m3": 7850,
  "coating_density_kg_m3": 2400,
  "coating_thickness_m": 0.04,
  "contents_density_kg_m3": 0,
  "water_density_kg_m3": 1025
}
```

Result:

```json
{
  "submerged_weight_n_per_m": 744.4844047975608,
  "coated_diameter_m": 0.40385000000000004,
  "steel_mass_kg_per_m": 97.45251591742627,
  "coating_mass_kg_per_m": 109.73457475283004,
  "contents_mass_kg_per_m": 0.0,
  "displaced_water_mass_kg_per_m": 131.29673340241118
}
```
