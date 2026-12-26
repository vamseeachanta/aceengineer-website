# `buried_pipe_cover_screen`

`buried_pipe_cover_screen` screens the trench and cover stack over a buried pipeline. A pipe rests on a bedding layer at the bottom of a trapezoidal trench and a stack of cover layers (sand, gravel, rock, silt or clay, each with a thickness and a submerged unit weight) is placed from the top of the bedding upward. The tool reports the quantities per km of the trench, the bedding, the pipe, each layer and any open trench, from the nominal trench geometry w (b - a) + s (b^2 - a^2); the overburden of the soil in the vertical block of pipe width above the springline, which for one layer is gamma' H D + gamma' D^2 (1/2 - pi/8), H being the cover over the crown; flotation in liquefied backfill as the pipe specific gravity over that of the saturated layer at the springline, (gamma' + rho_w g)/(rho_w g), against a ratio the user gives; and the available download, pipe submerged weight plus block overburden, against a required download the user gives in N/m. Sea water is 1025 kg/m3, the default of the engine. A cover stack above the seabed is refused: the berm option of the engine is not offered by this tool. A cover thinner than the pipe diameter and a silt or clay layer above the springline are warned. Given a sand friction angle (`uplift_friction_angle_deg`, and `uplift_roughness` r from -1 to 0 for the KP model), the tool adds the DNV-RP-F110 (October 2007) App. B.3 uplift resistance of a pipe in sand, Eq. (B.1) R = gamma' H D + gamma' D^2 (1/2 - pi/8) + f gamma' (H + D/2)^2 and Eq. (B.3), for every uplift factor model: K0 (Eq. (B.5)), KP (Eq. (B.6)), lower bound (Eq. (B.8)), upper bound fLB + 0.38 (Eq. (B.10)), mean fLB + 0.19 for 30 to 45 deg (Eq. (B.9)) and the Schaminee et al. (1990) lower bound quoted as Eq. (B.7). The lowest resistance governs, because a low f is unfavourable for uplift (App. B.3.3), and the ratio of the highest to the lowest shows the spread. The term is reported only for one sand layer from below the springline to the top of the cover. Given instead a remoulded shear strength (`uplift_remoulded_shear_strength_n_per_m2`) and a roughness r from 0 (smooth) to 1 (rough) (`uplift_clay_roughness`), the tool reports the DNV-RP-F110 (October 2007) App. B.4.3 uplift resistance of one ploughed clay layer, Table B-8: the local model eta Nc s_ur D (Eq. (B.22), eta 0.55, 0.65 and 0.80, Nc = 2 pi [1 + arctan((H + D/2)/D) (1 + r)/3] by Eq. (B.23), held at its value at 4.5 for a deeper pipe), the global model gamma' H D + 2 s_ur (H + D/2) and the drained model gamma' H D + f gamma' (H + D/2)^2 with f 0.25 and 0.40; the lowest of the three governs at each end of the ranges. It holds for 1 < H/D < 8 and is not established outside; s_ur outside 2 to 20 kN/m2 and gamma' outside 5.5 to 8.5 kN/m3 are warned. A friction angle and a shear strength together are refused. Given `uplift_jetted_clay` instead (alone: with a friction angle or a shear strength it is refused), the tool reports the Table B-8 jetting row for one jetted clay layer: the consolidated height H' = min(sqrt(k_gamma Cv t), Ht) (Eq. (B.31), k_gamma 2 unless given, consolidation complete at Ht^2/(k_gamma Cv), Eq. (B.32)), the consolidation stress height Hcons = [1 - K0 tan(phi) (Ht - D/2)/B] H' >= 0 with K0 = 1 - sin(phi) of the trench wall clay and B the trench width (Eq. (B.33)), the local model eta Nc (su/s'v) gamma' Hcons D and the global model gamma' Hcons (D + (su/s'v) Hcons), with eta 0.55 and 0.80 and su/s'v 0.22 and 0.26; the lower governs at each end. It holds for 1 < H/D < 8. Ht is the fluidised height after the settlement loss F110 B.4.6 notes, which the user applies, and the Eq. (B.33) condition K0 s'v tan(phi) < alpha su of the wall clay is not checked. Uplift in intact clay, rock and layered covers is not established. The values are characteristic: the F110 Sec. 8.3 factor gamma_UR is not applied, and the download check keeps the zero-shear overburden. Vertical stability follows DNV-RP-F109 (October 2010): flotation in water by Sec. 3.2, Eq. (3.1), gamma_W / s_g <= 1.00 with gamma_W = 1.1; in liquefied backfill the pipe should not be lighter than the soil, a minimum ratio of 1.00 (Sec. 3.3), reported beside the ratio the user gives; and sinking passes (Sec. 3.3) for a pipe lighter than the saturated springline layer. The sinking depth of a heavier pipe (a bearing check of the liquefied layer) and a calculated required download are not established (digitalmodel #7717). F109 checks sinking with maximum and flotation with minimum content density; the tool takes one specific gravity, so run it once for each. The engine is digitalmodel `subsea.pipeline.cover_screen.buried_pipe_cover_screen`. The example is the first test case of digitalmodel #7717, with a ratio of 1.0 and a demand of 6000 N/m added.

Prompt:

> A 0.5 m pipe of 1500 N/m submerged weight and specific gravity 2.2 lies on 0.2 m of bedding in a 2 m deep trench, 1 m wide at the bottom with side slopes of 1.5 horizontal to 1 vertical. It is covered by 0.8 m of sand backfill with a submerged unit weight of 9000 N per cubic metre and then 1 m of rock cover of 11000 N per cubic metre. With a required specific gravity ratio of 1.0 and a required download of 6000 N/m, give the quantities per km, the overburden over the pipe, the flotation ratio and the download margin.

Arguments:

```json
{
  "pipe_outer_diameter_m": 0.5,
  "pipe_submerged_weight_n_per_m": 1500,
  "pipe_specific_gravity": 2.2,
  "trench_depth_m": 2,
  "trench_bottom_width_m": 1,
  "trench_side_slope_h_per_v": 1.5,
  "bedding_thickness_m": 0.2,
  "layers": [
    {
      "name": "sand backfill",
      "material": "sand",
      "thickness_m": 0.8,
      "submerged_unit_weight_n_per_m3": 9000
    },
    {
      "name": "rock cover",
      "material": "rock",
      "thickness_m": 1,
      "submerged_unit_weight_n_per_m3": 11000
    }
  ],
  "flotation_safety_factor": 1,
  "required_download_n_per_m": 6000
}
```

Result:

```json
{
  "cover_over_crown_m": 1.3,
  "overburden_block_n_per_m": 7091.427066177871,
  "berm": {
    "status": "none",
    "height_m": 0
  },
  "liquefied_backfill": {
    "layer": "sand backfill",
    "soil_specific_gravity": 1.8953605772489126,
    "ratio": 1.160729006611115,
    "f109_minimum_ratio": 1,
    "f109_status": "pass",
    "basis": "DNV-RP-F109 (October 2010) Sec. 3.3",
    "required_ratio": 1,
    "status": "pass"
  },
  "vertical_stability_in_water": {
    "safety_factor": 1.1,
    "utilisation": 0.5,
    "status": "pass",
    "basis": "DNV-RP-F109 (October 2010) Sec. 3.2, Eq. (3.1)"
  },
  "sinking": {
    "status": "not established",
    "basis": "DNV-RP-F109 (October 2010) Sec. 3.3",
    "reason": "sinking in liquefied backfill needs a bearing check of the liquefied layer, which this screen does not make",
    "soil_specific_gravity": 1.8953605772489126
  },
  "uplift_shear_resistance": {
    "status": "not established",
    "reason": "no uplift_friction_angle_deg supplied; the overburden is the zero-shear term only (DNV-RP-F110, October 2007, App. B.3)"
  },
  "download": {
    "available_n_per_m": 8591.427066177872,
    "required_n_per_m": 6000,
    "margin_n_per_m": 2591.427066177872,
    "status": "pass"
  },
  "quantities_per_km": [
    {
      "item": "trench",
      "volume_per_km_m3": 8000
    },
    {
      "item": "bedding",
      "volume_per_km_m3": 260
    },
    {
      "item": "pipe",
      "volume_per_km_m3": 196.34954084936206
    },
    {
      "item": "sand backfill",
      "volume_per_km_m3": 2043.650459150638
    },
    {
      "item": "rock cover",
      "volume_per_km_m3": 5500
    },
    {
      "item": "open trench",
      "volume_per_km_m3": 0
    }
  ]
}
```

| Item | Volume per km [m3] |
|---|---|
| trench | 8000.00 |
| bedding | 260.00 |
| pipe | 196.35 |
| sand backfill | 2043.65 |
| rock cover | 5500.00 |
| open trench | 0.00 |

Table: quantities per km of the example, rounded from the result above.

The cover over the crown is 1.3 m. The block overburden is 9000 x 0.3 x 0.5 + 9000 x 0.25 x (1/2 - pi/8) + 11000 x 1.0 x 0.5 = 7091.43 N/m, so the available download is 1500 + 7091.43 = 8591.43 N/m and the margin over the required 6000 N/m is 2591.43 N/m. The saturated sand at the springline has a specific gravity of 1.895, and the pipe over soil ratio of 1.161 is at least the required 1.0. Pipe, bedding and layers fill the 8000 m3 of trench per km. No warning is given: the cover is thicker than the pipe diameter and neither layer is silt or clay.
