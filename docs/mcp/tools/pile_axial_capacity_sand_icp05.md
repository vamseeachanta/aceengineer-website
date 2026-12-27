# `pile_axial_capacity_sand_icp05`

`pile_axial_capacity_sand_icp05` gives the static axial capacity of a driven open- or closed-ended pile in siliceous sand from a CPT profile, by ICP-05 (Jardine et al. 2005) as restated in Gandina (2018), TU Delft MSc thesis, Tables 2.1 and 2.2. Shaft friction follows Table 2.1: tau_f = a (0.029 b qc (s'v / pref)^0.13 max(h / R*, 8)^-0.38 + ds'rd) tan delta_f, with R* = (R^2 - Ri^2)^0.5, ds'rd = 4 G0 dy / D, dy = 0.02 mm, G0 = 185 qc qc1N^-0.7, pref = 100 kPa, a = 0.9 for an open-ended pile in tension and b = 0.8 in tension. It is integrated by the trapezoidal rule over the CPT depths, 4000 uniform steps and the h / R* = 8 point. Base resistance follows Table 2.2 from qc,avg, the mean qc within 1.5 D of the tip: closed-ended max(1 - 0.5 log(D / D_CPT), 0.3) qc,avg; open-ended Ar qc,avg when unplugged and max(0.5 - 0.25 log(D / D_CPT), 0.15, Ar) qc,avg when plugged, by the plug test on Di, Dr and qc,avg. There is no base in tension. The constant-volume pile-sand interface friction angle delta_f (exclude peak values) and, for an open-ended pile, the relative density Dr are inputs. It is a port of digitalmodel `geotechnical.pile_axial_icp05.icp05_axial_capacity`, part of digitalmodel issue 7316. Not established here: the primary ICP-05 text (log is read as log10, and the Table 2.1 notes form of G0 is used), NGI-05, the non-circular base value 0.7, filtered qc,avg for layered sand and pile and plug weight in tension. The inputs below are synthetic uniform sand chosen for hand arithmetic.

Prompt:

> A closed-ended pile of 1 m outside diameter (inner diameter 0 m) is driven 20 m into uniform sand with qc 10 MPa and a submerged unit weight of 10 kN/m3, constant-volume pile-sand interface friction angle 29 deg. What are its shaft, base and total compression capacity by ICP-05?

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
  "penetration_m": 20,
  "delta_f_deg": 29
}
```

Result:

```json
{
  "load_direction": "compression",
  "shaft_kn": 3602.8461692287133,
  "base_kn": 2356.194490192345,
  "total_kn": 5959.040659421058,
  "plugged": null,
  "equivalent_radius_m": 0.5,
  "qc_avg_kpa": 10000.0,
  "delta_f_deg": 29.0
}
```

The base is 0.3 x 10 000 x pi x 1^2 / 4 = 2356.2 kN, because 1 - 0.5 log10(1 / 0.036) = 0.278 is below the 0.3 floor. The shaft is 3602.8 kN on this grid; a Simpson integral of Table 2.1 for this uniform sand, written by hand in the tool test, agrees within 1e-4.
