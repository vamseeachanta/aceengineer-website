# `propagating_buckle`

Units: the water depth is read in m. Depths from 1 m are ordinary. For 1 to 4 m, the reply states in `assumptions` when the same number in km would not pass.

`propagating_buckle` returns the arrestor limit and the unfactored propagating buckle pressure of an empty pipe, p_p = 24 SMYS (t/D)^2.4 (API RP 1111 Section 4.3.2 as implemented by digitalmodel). Supply `outside_diameter_m`, `wall_thickness_m` and `smys_mpa`; optional `water_depth_m` compares that depth with both limits, and optional `seawater_density_kg_m3` defaults to 1025.

- `arrestor_pressure_limit_mpa` and `arrestor_water_depth_limit_m` are the design limit: 0.80 p_p, the factor of API RP 1111 (2009) Equation (18). Buckle arrestors come into question from this depth.
- `transition_water_depth_m` is the depth at which hydrostatic pressure equals p_p. No design factor is applied to it, so it is not a design limit.
- Beyond the transition depth the reply warns that a buckle, once started, will run along the pipe at that depth, and that buckle arrestors or a thicker wall are the usual answers (added 31 Dec 2026).

Prompt:

> An empty steel pipe has an outside diameter of 0.32385 m, a wall thickness of 0.0127 m and an SMYS of 448.16 MPa. What is the unfactored propagating buckle pressure, and from what water depth do buckle arrestors come into question?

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
  "arrestor_design_factor": 0.8,
  "arrestor_pressure_limit_mpa": 3.6227460128293547,
  "arrestor_water_depth_limit_m": 360.2840320061017,
  "propagating_buckle_pressure_mpa": 4.528432516036693,
  "transition_water_depth_m": 450.35504000762717,
  "d_over_t": 25.500000000000004
}
```

## Changed on 19 December 2026

The factor was only mentioned in the notes. It is now a separate result. The values of p_p and the transition depth are unchanged.

| Case: the pipe above | Before | Now |
|---|---|---|
| Limit that a reader would take for arrestors | 4.53 MPa, 450 m (unfactored) | 3.62 MPa, 360 m |
| Water depth 400 m | `depth_exceeds_transition` false, no note | `depth_exceeds_arrestor_limit` true, with a warning |

Table: `propagating_buckle` before and after the correction.
