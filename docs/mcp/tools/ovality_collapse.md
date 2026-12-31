# `ovality_collapse`

`ovality_collapse` solves the cubic collapse interaction equation (EPRG 2022 Equation (3)) for the unfactored characteristic collapse pressure in MPa. Supply `outside_diameter_m`, `wall_thickness_m`, `smys_mpa`, `youngs_modulus_mpa`, `poisson_ratio` and the initial `ovality_fraction` f0 = (Dmax - Dmin)/D. The plastic term uses f_y = 0.96 SMYS (alpha_U 0.96, DNV-OS-F101 2013 Eq. 5.4, value assumed). No design factors are applied.

Prompt:

> What is the unfactored collapse pressure in MPa of a pipe with a 1 m outside diameter and a 0.05 m wall, with SMYS 350 MPa, Young's modulus 144000 MPa, Poisson's ratio 0 and an initial ovality of 0.005?

Arguments:

```json
{
  "outside_diameter_m": 1,
  "wall_thickness_m": 0.05,
  "smys_mpa": 350,
  "youngs_modulus_mpa": 144000,
  "poisson_ratio": 0,
  "ovality_fraction": 0.005
}
```

Result:

```json
{
  "collapse_pressure_mpa": 27.33652558030562,
  "elastic_collapse_pressure_mpa": 36.00000000000001,
  "plastic_collapse_pressure_mpa": 33.6,
  "d_over_t": 20
}
```

Warning: Unfactored result. Apply the design factors of the governing code before comparing with external pressure.
