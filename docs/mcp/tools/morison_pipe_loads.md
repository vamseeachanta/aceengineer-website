# `morison_pipe_loads`

`morison_pipe_loads` returns instantaneous drag, inertia, their signed horizontal sum and lift in N/m for a fixed pipe. Supply `coated_diameter_m` in metres, `water_density_kg_m3` in kg/m3 and signed `water_velocity_m_s` and `water_acceleration_m_s2` across the pipe at the same instant. The Morison equation uses drag and inertia coefficients `cd` and `cm`. A separate quadratic lift term uses `cl`. Supply all three coefficients. A single sample cannot establish the extreme-cycle peaks required by `stability_weight`.

Prompt:

> A fixed pipe has a coated diameter of 0.4239 m. At one instant the water velocity across it is 1 m/s and the acceleration is 0.5 m/s² in the same direction. Use a water density of 1025 kg/m³, Cd = 0.7, Cm = 3.29 and Cl = 0.9. What are the drag, inertia, total horizontal force and lift?

Arguments:

```json
{
  "coated_diameter_m": 0.4239,
  "water_velocity_m_s": 1,
  "water_acceleration_m_s2": 0.5,
  "water_density_kg_m3": 1025,
  "cd": 0.7,
  "cm": 3.29,
  "cl": 0.9
}
```

Result:

```json
{
  "drag_n_per_m": 152.074125,
  "inertia_n_per_m": 237.96138182644256,
  "total_horizontal_n_per_m": 390.03550682644254,
  "lift_n_per_m": 195.523875
}
```

Warning: The stability_weight tool requires extreme-cycle peaks. A single sample cannot establish them.
