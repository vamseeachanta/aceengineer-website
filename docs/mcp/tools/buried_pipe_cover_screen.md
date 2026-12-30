# `buried_pipe_cover_screen`

The worked example fails flotation in liquefied backfill. Its pipe-to-soil specific gravity ratio is 0.928586 against the caller’s minimum of 1.0. Water flotation, sinking and download pass under the assumptions below. Check both content cases and the applicable standard before using the result.

`buried_pipe_cover_screen` screens the trench and cover stack over a buried pipeline. A pipe rests on a bedding layer at the bottom of a trapezoidal trench and a stack of cover layers (sand, gravel, rock, silt or clay, each with a thickness and a submerged unit weight) is placed from the top of the bedding upward. The tool reports the quantities per km of the trench, the bedding, the pipe, each layer and any open trench, from the nominal trench geometry w (b - a) + s (b^2 - a^2); the overburden of the soil in the vertical block of pipe width above the springline, which for one layer is gamma' H D + gamma' D^2 (1/2 - pi/8), H being the cover over the crown; flotation in liquefied backfill as the pipe specific gravity over that of the saturated layer at the springline, (gamma' + rho_w g)/(rho_w g), against a ratio the user gives; and the available download, pipe submerged weight plus block overburden, against a required download the user gives in N/m. Sea water is 1025 kg/m3, the default of the engine. A cover stack above the seabed is refused: the berm option of the engine is not offered by this tool. A cover thinner than the pipe diameter and a silt or clay layer above the springline are warned.

The uplift models follow digitalmodel. The DNV-RP-F110 (October 2007) clause, equation and table attributions below are **assumed pending verification**. For either model the top layer must extend strictly below the springline. A layer starting at the springline gives no established uplift resistance.

**Sand.** With `uplift_friction_angle_deg` the tool evaluates R = gamma' H D + gamma' D^2 (1/2 - pi/8) + f gamma' (H + D/2)^2 and an alternative resistance (assumed App. B.3, B.1 and B.3). The factor models are K0, KP (with `uplift_roughness` from -1 to 0), Schaminee, lower bound, mean and upper bound. The assignments to B.5–B.10, the angle limits, the offsets and the Schaminee warning are assumed. The lower bound varies from 0.1 at 30 deg to 0.6 at 45 deg and stays constant outside that interval. The upper bound adds 0.38. The mean adds 0.19 and applies only from 30 to 45 deg. Above 40 deg the Schaminee model may overestimate resistance. The lowest resistance governs and the ratio of the highest to the lowest shows the spread.

The engine reports sand mobilisation at 0.005H to 0.010H. The upper endpoint **0.010H is assumed** for App. B.3.3. The alternative range attributed to Table B-2 is 0.005H to 0.008H. At H = 1.3 m these give 6.5–13.0 mm and 6.5–10.4 mm respectively.

**Ploughed clay.** With remoulded shear strength (`uplift_remoulded_shear_strength_n_per_m2`) and roughness r from 0 (smooth) to 1 (rough) (`uplift_clay_roughness`), the lowest of three resistances governs at each end of the ranges. The attributions to App. B.4.3, B.22–B.24 and Table B-8 are assumed.

- The local model uses eta Nc s_ur D with eta 0.55, 0.65 and 0.80 and Nc = 2 pi [1 + arctan((H + D/2)/D) (1 + r)/3]. Holding Nc constant beyond (H + D/2)/D = 4.5 is an engine assumption.
- The simplified Table B-8 global model uses gamma' H D + 2 s_ur (H + D/2). It omits the gamma' D^2 (1/2 - pi/8) term attributed to B.24.
- The drained model uses gamma' H D + f gamma' (H + D/2)^2 with f 0.25 and 0.40.

The clay screen requires 1 < H/D < 8 and warns for s_ur outside 2 to 20 kN/m2 or gamma' outside 5.5 to 8.5 kN/m3. A friction angle and a shear strength together are refused. Uplift in jetted or intact clay, rock and layered covers is not established. The values are characteristic: the F110 Sec. 8.3 factor gamma_UR is not applied, and the download check keeps the zero-shear overburden.

## Vertical stability

The [DNV archive](https://rules.dnv.com/servicedocuments/dnvpm) lists [DNV-RP-F109 (October 2010), On-Bottom Stability Design of Submarine Pipelines](https://rules.dnv.com/docs/pdf/dnvpm/codes/docs/2010-10/RP-F109.pdf#page=9). The screen’s F109 interpretations are **assumed pending verification** for the project.

- **Water flotation** uses gamma_W / s_g <= 1.00 with an assumed factor of 1.1. Sec. 3.2, Eq. (3.1) allows this factor when the probability of negative buoyancy has not been shown to be sufficiently low. The screen always uses 1.1.
- **Flotation in liquefied backfill** compares the pipe-to-soil specific gravity ratio with an assumed minimum of 1.00 attributed to Sec. 3.3. The caller’s specified ratio is a separate check.
- **Sinking** passes when the pipe is lighter than the saturated layer at the springline. This exemption from further analysis is an assumption attributed to Sec. 3.3. At equal or greater specific gravity, sinking is not established. The model does not calculate sinking depth.

The tool accepts one pipe specific gravity per run. Use minimum content density for flotation and maximum for sinking under the assumed Sec. 3.3 interpretation. The engine is digitalmodel `subsea.pipeline.cover_screen.buried_pipe_cover_screen`. The example uses the trench and pipe geometry from digitalmodel #7717.

The required download comes from the caller. Its assumed attribution to [DNV-RP-F110 (October 2007) Sec. 8.3](https://rules.dnv.com/docs/pdf/dnvpm/codes/docs/2007-10/RP-F110.pdf#page=31) remains unverified. That section describes specific cover design. It gives no download demand for this example.

## Inputs and limits

Use finite JSON numbers in the stated units. Diameter, pipe specific gravity, trench depth, bottom width and any flotation factor must be positive. Submerged pipe weight, side slope, bedding thickness and any download demand must be nonnegative. The bottom width must accommodate the pipe. Provide one to eight layers with distinct, nonblank names of at most 40 characters, a listed material, positive thickness and positive submerged unit weight. The names `trench`, `bedding`, `pipe` and `open trench` are reserved. Sand friction angle must lie strictly between 0 and 90 degrees. Clay strength must be positive and requires clay roughness. Omit optional inputs when unknown.

The upper layer owns a springline interface within 10⁻⁹ relative or 10⁻¹² m absolute, whichever is larger. The screen uses a relative tolerance of 10⁻⁹ for verdicts and inclusive geometry limits. A small signed download margin is shown even at the limit. The assumed unit check range is 4,000–16,000 N/m³. Outside it, a passing check that uses that weight reads `CHECK_UNITS`. Water flotation uses no layer weights.

Saved reports check the springline against the saved geometry. If the layer disagrees, the report omits the soil ratio and its plot bar, withholds both soil flotation checks and the sinking verdict, and asks for recalculation. Water and download retain their own checks. The original reply remains intact.

## Worked example

For one metre of pipe, [Archimedes’ principle](https://people.uncw.edu/olszewski/labsummer1/laboratory/archimedes.pdf#page=1) gives a displaced water weight of 1025 × 9.80665 × π × 0.5² / 4 = 1973.669505 N/m using [standard gravity](https://www.bipm.org/en/committees/cg/cgpm/3-1901/resolution-2). Using the unrounded value and the definition in the [DNV StableLines manual, Sec. 4.4.2](https://sesam.dnv.com/download/userdocumentation/stableLines-user-manual.pdf#page=26), the pipe’s seawater-relative specific gravity is 1 + submerged weight / displaced water weight = 1.7600056625.

Prompt:

> A 0.5 m pipe of 1500 N/m submerged weight and seawater-relative specific gravity 1.7600056625 lies on 0.2 m of bedding in a 2 m deep trench, 1 m wide at the bottom with side slopes of 1.5 horizontal to 1 vertical. It is covered by 0.8 m of sand backfill with a submerged unit weight of 9000 N per cubic metre and then 1 m of rock cover of 11000 N per cubic metre. With a required specific gravity ratio of 1.0 and a required download of 6000 N/m, give the quantities per km, the overburden over the pipe, the flotation ratio and the download margin.

Arguments:

```json
{
  "pipe_outer_diameter_m": 0.5,
  "pipe_submerged_weight_n_per_m": 1500,
  "pipe_specific_gravity": 1.7600056625,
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
    "ratio": 0.9285861928470739,
    "f109_minimum_ratio": 1,
    "f109_status": "fail",
    "basis": "DNV-RP-F109 (October 2010) Sec. 3.3",
    "source_status": "The minimum ratio of 1.00 is assumed pending verification of F109 Sec. 3.3.",
    "required_ratio": 1,
    "status": "fail"
  },
  "vertical_stability_in_water": {
    "safety_factor": 1.1,
    "utilisation": 0.6249979891755036,
    "status": "pass",
    "basis": "DNV-RP-F109 (October 2010) Sec. 3.2, Eq. (3.1)",
    "source_status": "The water factor of 1.1 is assumed pending verification of F109 Sec. 3.2, Eq. (3.1)."
  },
  "sinking": {
    "status": "pass",
    "basis": "DNV-RP-F109 (October 2010) Sec. 3.3",
    "source_status": "The sinking exemption for a lighter pipe is assumed pending verification of F109 Sec. 3.3.",
    "reason": "pipe lighter than the saturated springline layer: no further sinking analysis is required",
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

The cover over the crown is 1.3 m. The block overburden is 9000 x 0.3 x 0.5 + 9000 x 0.25 x (1/2 - pi/8) + 11000 x 1.0 x 0.5 = 7091.43 N/m, so the available download is 1500 + 7091.43 = 8591.43 N/m and the margin over the required 6000 N/m is 2591.43 N/m.

The saturated sand at the springline has a specific gravity of 1.895, so the pipe to soil ratio is 0.928586. It falls below both the specified ratio of 1.0 and the assumed F109 minimum of 1.0. Flotation in liquefied backfill fails. With the assumed water factor of 1.1, water flotation passes at a utilisation of 0.624998. The lighter pipe passes sinking under the assumed exemption. Pipe, bedding and layers fill the 8000 m3 of trench per km. The cover exceeds the pipe diameter and neither layer is silt or clay. No warning is given.

## Continual improvement

Check the assumed unit weight range against project soil data and verify that the F109 and F110 assumptions apply to the project.
