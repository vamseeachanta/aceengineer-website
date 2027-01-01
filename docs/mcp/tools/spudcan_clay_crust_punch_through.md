# `spudcan_clay_crust_punch_through`

`spudcan_clay_crust_punch_through` screens a jack-up spudcan on a thin stiff clay crust over soft clay for punch-through. In the crust the net pressure is q_net(z) = min(N su_t, N su_b + 3 su_t (H - z) / D), cylindrical punching of the weak-layer paper (2015) equation 6 with 4 alpha = 3; below the crust it is N su_b. The gross pressure adds the effective overburden, and the load is the gross pressure times pi D² / 4. Two general-shear factors give the method spread: N = 6.34 (the circular factor of Hu et al. 2015, equation 5) and N = 6.05 (the weak-layer paper's surface factor). The lower crust peak governs. Punch-through is flagged when the load at the crust base is below the peak and the preload reaches the peak. An optional thin-crust cone factor multiplies the measured crust strength; it is off unless given, and the range 1.5 to 1.9 quoted in digitalmodel #7713 is marked TO CONFIRM. An optional soft-clay strength gradient k (`soft_gradient_kpa_m`, digitalmodel #7790) gives su_b(z) = su_b + k (z - H); the soft-clay net pressure is then 6.34 su_b(z) + 0.56 k D, the Hu et al. (2015) equation 5 reference, and the crust punching branch rests on it. With k > 0 only N = 6.34 runs: the 6.05 factor has no published gradient term in this screen, so `peak_load_6_05_kn` is null and `punching_6.05` is listed as not established. The ISO 19905-1:2016 stiff-over-soft clay method (clause TO CONFIRM) and the SNAME T&RB 5-5A punching form are not established, and the result lists them as such. No safety factor is applied, and a false flag is not an installation acceptance. The inputs below are assumed values, the digitalmodel #7713 contract case, not a published case.

## Inputs and peak selection

Supply finite JSON numbers. Diameter and crust thickness must each be positive and at most 30 m. The soft-clay bottom must be deeper than the crust base and at most 100 m below mudline. Both measured strengths must be positive and at most 500 kPa. The adjusted crust strength must exceed the soft-clay strength. Each submerged unit weight may range from 0 to 15 kN/m³. Preload must be positive and at most 2,000,000 kN.

The optional cone factor must be positive and at most 5. The optional soft-clay gradient may range from 0 to 20 kPa/m. Omit unused options. The tool refuses nulls, booleans, text and arrays.

For each factor the screen checks the mudline, the crust base and any depth inside the crust where the two pressure branches meet. The governing curve includes this crossing alongside the regular samples. Deeper soft-clay loads do not compete for the crust peak.

A drop requires a descending gross punching branch and a peak above the base load by more than eight floating-point steps at the peak. The MCP preload comparison counts a relative shortfall of at most 10⁻⁹ as equality. The reported margin remains peak minus preload.

## Worked example

Prompt:

> A jack-up spudcan of 12 m diameter is preloaded to 30,000 kN. It sits on a 3 m stiff clay crust with an undrained shear strength of 80 kPa and a submerged unit weight of 7 kN per cubic metre, over soft clay of 15 kPa and 6 kN per cubic metre down to 24 m. Give the governing peak and crust-base reactions and say whether punch-through is flagged.

Arguments:

```json
{
  "diameter_m": 12,
  "crust_thickness_m": 3,
  "su_crust_kpa": 80,
  "su_soft_kpa": 15,
  "soft_bottom_m": 24,
  "crust_weight_kn_m3": 7,
  "soft_weight_kn_m3": 6,
  "preload_kn": 30000
}
```

Result:

```json
{
  "governing_method": "punching_6.05",
  "peak_reaction_kn": 17049.42333103181,
  "peak_reaction_depth_m": 0,
  "interface_load_kn": 12638.627245391737,
  "interface_depth_m": 3,
  "capacity_drop": true,
  "peak_load_6_34_kn": 17541.39674058397,
  "peak_load_6_05_kn": 17049.42333103181,
  "spread_ratio": 1.0288557213930347,
  "preload_kn": 30000,
  "preload_to_peak_ratio": 1.759590305051358,
  "punch_through_margin_kn": -12950.576668968191,
  "punch_through_flag": true,
  "crust_cone_factor": null,
  "su_crust_used_kpa": 80,
  "soft_gradient_kpa_m": 0,
  "not_established": [
    "iso_19905_1_2016",
    "sname_5_5a_brown_meyerhof"
  ],
  "curve": [
    {
      "tip_depth_m": 0,
      "pressure_kpa": 150.75,
      "load_kn": 17049.42333103181,
      "branch": "crust_punching"
    },
    {
      "tip_depth_m": 0.3,
      "pressure_kpa": 146.85,
      "load_kn": 16608.3437224678,
      "branch": "crust_punching"
    },
    {
      "tip_depth_m": 0.6,
      "pressure_kpa": 142.95,
      "load_kn": 16167.264113903791,
      "branch": "crust_punching"
    },
    {
      "tip_depth_m": 0.9,
      "pressure_kpa": 139.05,
      "load_kn": 15726.184505339788,
      "branch": "crust_punching"
    },
    {
      "tip_depth_m": 1.2,
      "pressure_kpa": 135.15,
      "load_kn": 15285.10489677578,
      "branch": "crust_punching"
    },
    {
      "tip_depth_m": 1.5,
      "pressure_kpa": 131.25,
      "load_kn": 14844.025288211773,
      "branch": "crust_punching"
    },
    {
      "tip_depth_m": 1.8,
      "pressure_kpa": 127.35,
      "load_kn": 14402.945679647764,
      "branch": "crust_punching"
    },
    {
      "tip_depth_m": 2.1,
      "pressure_kpa": 123.45,
      "load_kn": 13961.86607108376,
      "branch": "crust_punching"
    },
    {
      "tip_depth_m": 2.4,
      "pressure_kpa": 119.55,
      "load_kn": 13520.78646251975,
      "branch": "crust_punching"
    },
    {
      "tip_depth_m": 2.7,
      "pressure_kpa": 115.65,
      "load_kn": 13079.706853955746,
      "branch": "crust_punching"
    },
    {
      "tip_depth_m": 3,
      "pressure_kpa": 111.75,
      "load_kn": 12638.627245391737,
      "branch": "soft_clay_general_shear"
    },
    {
      "tip_depth_m": 24,
      "pressure_kpa": 237.75,
      "load_kn": 26888.89152207504,
      "branch": "soft_clay_general_shear"
    }
  ]
}
```

Warning: The preload reaches the governing peak in the crust and the resistance falls below it at the crust base: punch-through is possible. No dynamic run is made.

The bearing area is pi / 4 x 12² = 113.097 m². With N = 6.05 the peak is at the mudline, (6.05 x 15 + 3 x 80 x 3 / 12) = 150.75 kPa, or 17,049.423 kN; at the crust base the pressure is 6.05 x 15 + 7 x 3 = 111.75 kPa, or 12,638.627 kN. With N = 6.34 the peak is 155.1 kPa, so the spread of the two peaks is 155.1 / 150.75 = 1.029 and N = 6.05 governs. The preload of 30,000 kN is 1.760 of the governing peak, so punch-through is flagged.

## Continual improvement

Check the screen against published load–penetration measurements when a complete soil profile and test geometry are available.
