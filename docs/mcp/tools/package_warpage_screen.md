# `package_warpage_screen`

`package_warpage_screen` estimates the bow of a bonded chip package layer stack after a uniform temperature change, such as cooling from reflow. Layers are listed bottom to top. Plane sections and a free thermal strain alpha_i dT in each layer give two linear equations (zero net force and zero net moment) for the bottom-face strain and the curvature; for two layers this is Timoshenko's bi-metal formula (J. Opt. Soc. Am. 11(3), 1925, pp. 233-255). Positive curvature puts the top layer on the convex side. By default, the warpage over each of the die and substrate diagonals is the sagitta of a circular arc of that curvature, R - sqrt(R^2 - (L/2)^2). The CTE-mismatch strain is (largest CTE - smallest CTE) x |dT|. A caller limit `warpage_limit_um` is compared with the substrate-diagonal warpage. The die must fit within the substrate with long sides aligned, with or without `die_layers`; an overhanging die is refused. With `die_layers` n, the model assumes a centred die with its long sides parallel to the long sides of the substrate. The top n layers cover only the die. The full stack bends over the part of the substrate diagonal inside the die, whose length is the substrate diagonal times the smaller of the two corresponding die-to-substrate side ratios. Beyond the die edge the model uses the curvature of the lower layers alone (zero for one layer). The substrate result is the peak-to-valley deflection along that strip (digitalmodel #8401). The separate die result uses the full die diagonal. Moduli are used as given: E for a beam, or E / (1 - nu) for a biaxially bent plate. It is a port of digitalmodel `thermal.package_thermal.package_warpage_screen`, part of digitalmodel issue 8060. JESD22-B112 is a warpage measurement method and sets no acceptance limit, so a pass or fail needs `warpage_limit_um` from the caller. Not established: the shear build-up zone at the die edge when `die_layers` is given and temperature-dependent CTE and modulus. A flat stack returns `radius_m` null, where the engine returns an infinite radius. The inputs below are a synthetic stack chosen for hand arithmetic.

Prompt:

> A 40 x 30 mm substrate of two equal 0.5 mm layers (E 100 GPa, CTE 3 and 17 ppm/K) under a 10 x 10 mm die is heated 200 K from its stress-free state. What is the curvature and the warpage over each diagonal?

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
  "stack_layers": [
    {
      "cte_ppm_per_k": 3,
      "modulus_gpa": 100,
      "thickness_mm": 0.5
    },
    {
      "cte_ppm_per_k": 17,
      "modulus_gpa": 100,
      "thickness_mm": 0.5
    }
  ],
  "reflow_delta_t_c": 200
}
```

Result:

```json
{
  "curvature_1_m": 4.199999999999999,
  "radius_m": 0.23809523809523814,
  "convex_side": "top layer",
  "mid_plane_strain": 0.002,
  "total_thickness_mm": 1,
  "warpage": {
    "die": {
      "diagonal_mm": 14.142135623730951,
      "warpage_um": 105.02316271590595
    },
    "substrate": {
      "diagonal_mm": 50,
      "warpage_um": 1316.1376585058838
    }
  },
  "die_footprint": null,
  "cte_mismatch_strain": 0.0028,
  "limit": {
    "status": "not established",
    "gap": "Supply the applicable acceptance limit in warpage_limit_um."
  },
  "not_established": [
    "die smaller than substrate (local bending under the footprint)",
    "temperature-dependent CTE and modulus, viscoelastic mould compound"
  ]
}
```

Warning: The model assumes every layer covers the substrate span. For a smaller die, pass die_layers to model the lower layers beyond its edge. Actual substrate bending can extend beyond the die footprint.

With equal thickness and modulus the curvature is 1.5 x (17 - 3) x 1e-6 x 200 K / 1 mm = 4.2 1/m, so the top layer is convex and R = 0.238 m. Over the 50 mm substrate diagonal the sagitta is 0.238 - sqrt(0.238^2 - 0.025^2) m = 1316.138 um; over the 14.142 mm die diagonal it is 105.023 um. The mid-plane strain is the mean free strain, 10e-6 x 200 = 2e-3. Cooling 200 K from the stress-free state gives the same warpage with the bottom layer convex.
