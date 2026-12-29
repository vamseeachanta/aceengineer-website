# `pile_axial_capacity_sand_cpt`

`pile_axial_capacity_sand_cpt` gives the static axial capacity of a driven open- or closed-ended pile in siliceous sand from a CPT profile, by the Unified CPT-based method of Lehane et al. (2020). Shaft friction follows Table 4: tau_f = (ft/fc) [(qc / 44) Are^0.3 max(1, h / D)^-0.4 + (qc / 10) (qc / s_v)^-0.33 (dCPT / D)] tan 29 deg, with PLR = tanh[0.3 (Di / dCPT)^0.5], Are = 1 - PLR (Di / D)^2 and ft/fc = 0.75 in tension. It is integrated by the trapezoidal rule on 4000 equal intervals along the shaft, with additional nodes at the supplied CPT depths and at h/D = 1. Base resistance follows Table 5: q_b0.1 = (0.12 + 0.38 Are) qp, with qp the mean qc within 1.5 D above and below the tip. Compression requires L ≥ 1.5 D. Tension uses only shaft resistance. If the window extends above the mudline, the tool flags qp as a partial average from the mudline to L + 1.5 D. This value cannot establish base resistance. The profile is three arrays of one value per depth, from 0 at the mudline to at least L + 1.5 D. It is a port of digitalmodel `geotechnical.pile_axial_cpt.unified_axial_capacity`, part of digitalmodel issue 7316. Not established here: filtered qp for layered sand, the ICP-05, UWA-05, Fugro-05 and NGI-05 methods, pile and plug weight in tension, and piles over 3 m diameter, for which the paper holds no data. The inputs below are synthetic uniform sand chosen for hand arithmetic.

Prompt:

> A closed-ended pile of 1 m outside diameter (inner diameter 0 m) is driven 20 m into uniform sand with qc 10 MPa and a submerged unit weight of 10 kN/m3. What are its shaft, base and total compression capacity by the Unified CPT method?

Arguments:

```json
{
  "depth_m": [
    0,
    1,
    2,
    3,
    4,
    5,
    6,
    7,
    8,
    9,
    10,
    11,
    12,
    13,
    14,
    15,
    16,
    17,
    18,
    19,
    20,
    21,
    22
  ],
  "qc_kpa": [
    10000,
    10000,
    10000,
    10000,
    10000,
    10000,
    10000,
    10000,
    10000,
    10000,
    10000,
    10000,
    10000,
    10000,
    10000,
    10000,
    10000,
    10000,
    10000,
    10000,
    10000,
    10000,
    10000
  ],
  "sigma_v_kpa": [
    0,
    10,
    20,
    30,
    40,
    50,
    60,
    70,
    80,
    90,
    100,
    110,
    120,
    130,
    140,
    150,
    160,
    170,
    180,
    190,
    200,
    210,
    220
  ],
  "outer_diameter_m": 1,
  "inner_diameter_m": 0,
  "penetration_m": 20
}
```

Result:

```json
{
  "load_direction": "compression",
  "shaft_kn": 3973.541121857787,
  "base_kn": 3926.9908169872415,
  "total_kn": 7900.531938845028,
  "plug_length_ratio": 0,
  "effective_area_ratio": 1,
  "qp_kpa": 10000
}
```

The base is (0.12 + 0.38) x 10 000 x pi x 1^2 / 4 = 3927.0 kN. The 1 m and 0.1 m CPT grids both give 3973.54 kN for the shaft, matching the closed-form integral to 0.01 kN.
