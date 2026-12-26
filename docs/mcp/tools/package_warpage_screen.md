# `package_warpage_screen`

`package_warpage_screen` estimates the bow of a bonded chip package layer stack after a uniform temperature change from its stress-free state, for example cooling from reflow. Layers are listed bottom to top, each with its CTE, modulus and thickness. Plane sections with zero net force and zero net moment per unit width give the bottom-face strain and the curvature; for two layers this is the bi-metal curvature of S. Timoshenko, Analysis of bi-metal thermostats, J. Opt. Soc. Am. 11(3), 1925, pp. 233-255. The moduli are used as given: E for a beam, or E / (1 - nu) for a biaxially bent plate. The warpage over the die diagonal and over the substrate diagonal is the circular-arc sagitta R - sqrt(R^2 - (L/2)^2). The result also gives the convex side, the mid-plane strain, the CTE-mismatch strain (max CTE - min CTE) |dT| and, when the caller passes `warpage_limit_um`, the substrate-diagonal warpage against that limit. It is a port of digitalmodel `thermal.package_thermal.package_warpage_screen`, part of digitalmodel issue 8060. Not established: JEDEC JESD22-B112 warpage limits by package size (not built in; the caller states a limit), a die smaller than its substrate (every layer is taken to cover the whole span), and temperature-dependent or viscoelastic material data. The inputs below are a synthetic stack chosen for hand arithmetic.

Prompt:

> Two 0.5 mm layers of 100 GPa with CTE 3 and 17 ppm/K form a 40 x 30 mm substrate under a 10 x 10 mm die and are heated by 100 K from the stress-free state. What are the curvature and the warpage over each diagonal?

Arguments:

```json
{
  "die_dims_mm": [
    10,
    10
  ],
  "substrate_dims_mm": [
    40,
    30
  ],
  "layer_cte_ppm_per_k": [
    3,
    17
  ],
  "layer_moduli_gpa": [
    100,
    100
  ],
  "layer_thicknesses_mm": [
    0.5,
    0.5
  ],
  "reflow_delta_t_c": 100
}
```

Result:

```json
{
  "curvature_1_m": 2.0999999999999996,
  "radius_m": 0.4761904761904763,
  "convex_side": "top layer",
  "mid_plane_strain": 0.001,
  "total_thickness_mm": 1,
  "warpage": {
    "die": {
      "diagonal_mm": 14.142135623730951,
      "warpage_um": 52.502894381634135
    },
    "substrate": {
      "diagonal_mm": 50,
      "warpage_um": 656.7028215255788
    }
  },
  "cte_mismatch_strain": 0.0014,
  "limit": {
    "status": "not established",
    "gap": "JEDEC JESD22-B112 limit by package size is not built in; pass warpage_limit_um"
  },
  "not_established": [
    "JEDEC JESD22-B112 warpage limits by package size",
    "die smaller than substrate (local bending under the footprint)",
    "temperature-dependent CTE and modulus, viscoelastic mould compound"
  ]
}
```

Warning: every layer is taken to cover the substrate: a die smaller than its substrate bends the substrate only under its footprint, and that case is not established

Warning: no warpage limit given: JEDEC JESD22-B112 limits by package size are not built in

With equal moduli and equal thicknesses the curvature is 3/2 x (17 - 3) x 1e-6 x 100 K / 0.001 m = 2.1 1/m, so the radius is 0.476 m and the top layer, the one with the larger CTE, is on the convex side. Over the 50 mm substrate diagonal the sagitta is 0.476 - sqrt(0.476^2 - 0.025^2) m = 657 um; over the 14.1 mm die diagonal it is 53 um. The CTE-mismatch strain is 14e-6 x 100 = 0.0014. No limit was passed, so the limit check is not established.
