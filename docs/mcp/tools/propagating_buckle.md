# `propagating_buckle`

`propagating_buckle` returns the unfactored propagating buckle pressure in MPa, p_p = 24 SMYS (t/D)^2.4 (API RP 1111 Section 4.3.2 as implemented by digitalmodel), and the transition water depth at which hydrostatic pressure on an empty pipe equals p_p. Supply `outside_diameter_m`, `wall_thickness_m` and `smys_mpa`; optional `water_depth_m` adds the external pressure and its ratio to p_p, and optional `seawater_density_kg_m3` defaults to 1025. No propagation design factor is applied.

Prompt:

> An empty steel pipe has an outside diameter of 0.32385 m, a wall thickness of 0.0127 m and an SMYS of 448.16 MPa. What is the unfactored propagating buckle pressure, and at what water depth does hydrostatic pressure reach it?

Arguments:

```json
{
  "outside_diameter_m": 0.32385,
  "wall_thickness_m": 0.0127,
  "smys_mpa": 448.16
}
```

Result:

```json
{
  "propagating_buckle_pressure_mpa": 4.528432516036693,
  "transition_water_depth_m": 450.35504000762717,
  "d_over_t": 25.500000000000004
}
```
