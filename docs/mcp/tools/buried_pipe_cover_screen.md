# `buried_pipe_cover_screen`

The screen estimates trench and cover quantities per km, block overburden, flotation, sinking and available download for a buried pipeline. The pipe rests on bedding at the bottom of a trapezoidal trench.

**Inputs.** Use finite JSON numbers. Pipe diameter and trench depth must be positive. The bottom width must be at least the pipe diameter. Side slope, bedding thickness, submerged pipe weight and optional download demand must be nonnegative. The optional flotation factor must be positive. Seawater density is fixed at 1025 kg/m³.

Enter one to eight layers of sand, gravel, rock, silt or clay from the bedding upward. Each layer needs a unique nonblank name of at most 40 characters, a positive thickness and a positive submerged unit weight. The names `trench`, `bedding`, `pipe` and `open trench` are reserved. The stack must reach the crown and stay within the trench. The tool warns about cover thinner than the pipe diameter and about silt or clay above the springline.

The cross-sectional area between heights a and b is w (b − a) + s (b² − a²), where w is the bottom width and s is the side slope. The block overburden is the weight of soil above the springline in a vertical strip of pipe width D. For one layer this is gamma' H D + gamma' D² (1/2 − π/8), where H is the cover over the crown.

**Layered soil and download.** Displaced-area weighting and the download cap are website extensions to digitalmodel. The engine function `subsea.pipeline.cover_screen.buried_pipe_cover_screen` uses the saturated soil at the springline and adds the full block weight to the submerged pipe weight.

- **Flotation and sinking.** The layered-soil interpretation of [DNV-RP-F109 (October 2010)](https://rules.dnv.com/docs/pdf/dnvpm/codes/docs/2010-10/RP-F109.pdf) Sec. 3.3 is **assumed pending verification**. The clause compares pipe and soil specific weights without specifying how to combine layers. When the pipe displaces soils of different densities, the website uses the displaced cross-sectional area in each layer to calculate saturated soil SG = 1 + sum(gamma' A_layer)/(rho_w g A_pipe). The reported layer still identifies the springline. At an interface it is the upper layer.
- **Download.** The website adds the lesser of block overburden and established governing uplift resistance to the submerged pipe weight. Without an uplift model it uses the block weight, except when a requested clay model cannot establish resistance. The required download in N/m comes from the caller. Its assumed attribution to F110 Sec. 8.3 remains unverified.

The uplift models follow digitalmodel. The DNV-RP-F110 (October 2007) clause, equation and table attributions below are **assumed pending verification**. For either model the top layer must extend strictly below the springline. A layer starting at the springline gives no established uplift resistance.

**Sand.** With `uplift_friction_angle_deg` strictly between 0 and 90 degrees, the tool evaluates R = gamma' H D + gamma' D^2 (1/2 - pi/8) + f gamma' (H + D/2)^2 and an alternative resistance (assumed App. B.3, B.1 and B.3). The factor models are K0, KP (with `uplift_roughness` from -1 to 0), Schaminee, lower bound, mean and upper bound. The assignments to B.5–B.10, the angle limits, the offsets and the Schaminee warning are assumed. The lower bound varies from 0.1 at 30 deg to 0.6 at 45 deg and stays constant outside that interval. The upper bound adds 0.38. The mean adds 0.19 and applies only from 30 to 45 deg. Above 40 deg the Schaminee model may overestimate resistance. The lowest resistance governs and the ratio of the highest to the lowest shows the spread.

The engine reports sand mobilisation at 0.005H to 0.010H. The upper endpoint **0.010H is assumed** for App. B.3.3. The alternative range attributed to Table B-2 is 0.005H to 0.008H. At H = 1.3 m these give 6.5–13.0 mm and 6.5–10.4 mm respectively.

**Ploughed clay.** With positive remoulded shear strength (`uplift_remoulded_shear_strength_n_per_m2`) and roughness r from 0 (smooth) to 1 (rough) (`uplift_clay_roughness`), the lowest of three resistances governs at each end of the ranges. The attributions to App. B.4.3, B.22–B.24 and Table B-8 are assumed.

- The local model uses eta Nc s_ur D with eta 0.55, 0.65 and 0.80 and Nc = 2 pi [1 + arctan((H + D/2)/D) (1 + r)/3]. Holding Nc constant beyond (H + D/2)/D = 4.5 is an engine assumption.
- The simplified Table B-8 global model uses gamma' H D + 2 s_ur (H + D/2). It omits the gamma' D^2 (1/2 - pi/8) term attributed to B.24.
- The drained model uses gamma' H D + f gamma' (H + D/2)^2 with f 0.25 and 0.40.

The clay screen requires 1 < H/D < 8 and warns for s_ur outside 2 to 20 kN/m2 or gamma' outside 5.5 to 8.5 kN/m3. When the user supplies clay strength and the model does not apply, download is not established. The screen reports the reason and withholds the available load and margin. A friction angle and a shear strength together are refused. Uplift in jetted or intact clay, rock and layered covers is not established. The values are characteristic: the F110 Sec. 8.3 factor gamma_UR is not applied, and the download check gives no credit for additional shear resistance.

**Checks and saved reports.** The upper layer owns a springline interface within the larger of 10⁻¹² m and 10⁻⁹ times the springline height above the trench bottom. Inclusive limits use a relative tolerance of 10⁻⁹. The download margin retains its sign.

The assumed range for submerged unit weight is 4,000–16,000 N/m³. Outside this range, a pass that depends on the suspect weight reads `CHECK_UNITS`. Flotation in soil and sinking use all layers that displace pipe area. Download uses the layers above the springline, including any layer that crosses it. Water flotation uses no layer weights. Saved reports withhold passes for inputs that fail current checks. A change in the springline layer, soil ratio or available download hides the affected results until recalculation. Even when the numbers agree, a saved pass is withheld if the current check no longer passes. The original saved reply stays intact. For a check that reads `not established`, the report states no margin and no small-margin mark, and page one names the check and the reason.

**Vertical stability.** The water factor, minimum soil ratio and sinking exemption attributed to F109 are assumed pending verification for the project. For flotation in water the screen uses DNV-RP-F109 (October 2010) Sec. 3.2, Eq. (3.1), gamma_W / s_g <= 1.00 with gamma_W = 1.1. For flotation in liquefied backfill, it compares pipe SG divided by saturated soil SG with both the Sec. 3.3 minimum of 1.00 and the requested ratio. Sinking passes only when pipe SG is lower than soil SG. Otherwise sinking is `not established` because the screen does not calculate bearing capacity or sinking depth.

**Pipe and contents.** Run the screen with maximum contents density for sinking and minimum contents density for flotation. For each case, SG must be at least 1 and the expected submerged weight is (SG − 1) × 1025 × 9.80665 × πD²/4. The tolerance is the larger of 1% of this weight and 0.005 × 1025 × 9.80665 × πD²/4 to allow for SG rounded to two decimals. The supplied SG must also be within 1% of the SG implied by the weight. The screen checks water flotation, both soil flotation criteria and sinking with both SG values. If they give different verdicts, that check reads `not established` with the implied SG and the reason. For example, 1772.4 N/m with SG 1.89 implies SG 1.898023, above the saturated sand SG 1.895361, so sinking is not established. A weight of 196 N/m with SG 1.101 implies SG 1.099307, utilisation 1.000630, so water flotation is not established. The example uses the geometry of digitalmodel #7717. At SG 2.2 and D = 0.5 m the weight is 2368.4 N/m.

Prompt:

> A 0.5 m pipe of 2368.4 N/m submerged weight and specific gravity 2.2 lies on 0.2 m of bedding in a 2 m deep trench, 1 m wide at the bottom with side slopes of 1.5 horizontal to 1 vertical. It is covered by 0.8 m of sand backfill with a submerged unit weight of 9000 N per cubic metre and then 1 m of rock cover of 11000 N per cubic metre. With a required specific gravity ratio of 1.0 and a required download of 6000 N/m, give the quantities per km, the overburden over the pipe, the flotation ratio and the download margin.

Arguments:

```json
{
  "pipe_outer_diameter_m": 0.5,
  "pipe_submerged_weight_n_per_m": 2368.4,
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
    "basis": "DNV-RP-F109 (October 2010) Sec. 3.3 (assumed)",
    "required_ratio": 1,
    "status": "pass",
    "source_status": "The minimum ratio of 1.00 is assumed pending verification of F109 Sec. 3.3."
  },
  "vertical_stability_in_water": {
    "safety_factor": 1.1,
    "utilisation": 0.5,
    "status": "pass",
    "basis": "DNV-RP-F109 (October 2010) Sec. 3.2, Eq. (3.1) (assumed)",
    "source_status": "The water factor of 1.1 is assumed pending verification of F109 Sec. 3.2, Eq. (3.1)."
  },
  "sinking": {
    "status": "not established",
    "basis": "DNV-RP-F109 (October 2010) Sec. 3.3 (assumed)",
    "reason": "sinking in liquefied backfill needs a bearing check of the liquefied layer, which this screen does not make",
    "soil_specific_gravity": 1.8953605772489126,
    "source_status": "The sinking exemption for a lighter pipe is assumed pending verification of F109 Sec. 3.3."
  },
  "uplift_shear_resistance": {
    "status": "not established",
    "reason": "no uplift_friction_angle_deg supplied; the overburden is the zero-shear term only (DNV-RP-F110, October 2007, App. B.3)"
  },
  "download": {
    "available_n_per_m": 9459.827066177872,
    "required_n_per_m": 6000,
    "margin_n_per_m": 3459.8270661778715,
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

The cover over the crown is 1.3 m. The block overburden is 9000 x 0.3 x 0.5 + 9000 x 0.25 x (1/2 - pi/8) + 11000 x 1.0 x 0.5 = 7091.43 N/m, so the available download is 2368.40 + 7091.43 = 9459.83 N/m and the margin over the required 6000 N/m is 3459.83 N/m. The displaced sand has SG 1 + 9000 / (1025 × 9.80665) = 1.895361. The pipe to soil ratio of 1.160729 passes the required ratio and the assumed F109 minimum of 1.0. Water utilisation is 1.1 / 2.2 = 0.5. Sinking is not established because the pipe is heavier than the displaced soil. Pipe, bedding and layers fill the 8000 m3 of trench per km. No warning is given: the cover is thicker than the pipe diameter and neither layer is silt or clay.

If the sand instead consists of 0.10 m and 0.15 m layers beneath the rock, each material displaces half the pipe area. At pipe SG 2 and submerged weight 1973.669505 N/m, soil SG is 1 + 10000 / 10051.81625 = 1.994845. The ratio is 1.002584. Flotation passes at 1.0 and sinking is not established.

## Continual improvement

Check the layered-soil assumptions against published guidance on pipelines crossing soil interfaces as it becomes available.
