# `tug_rom31_current_factor`

`tug_rom31_current_factor` gives the beam current pressure factor C_CT of Puertos del Estado ROM 3.1-99 (Spanish edition, free from puertos.es) for a water depth and a ship draft, values and table numbers only. The Table 4.2 curve (p. 134) and deep-water value are assumed pending verification. The tool interpolates linearly from depth/draft 1.2 to 7.0. The endpoint of 1.06 at 7.0 was not sampled. Each node has its own uncertainty. Between nodes the tool uses the larger adjacent uncertainty, increased where needed from 5.8 to 7.0 to include 1.00 because the visible edge may overstate C_CT. Beyond 7.0 the tool assumes 1.00 with no uncertainty estimate. Below 1.2 it returns no value. The reported disagreement between the text and graph there is unverified. This tool and `tug_rom31_beam_coefficients` given `water_depth_m` read one shared copy of the curve (`mcp-server/rom31-current.js`), so they give the same C_CT and uncertainty from depth/draft 1.2 upward; below 1.2 this tool returns no value and the beam tool refuses the depth. The output `c_ct` can also be passed to `tug_rom31_beam_coefficients` as its `c_ct` input. It is a port of digitalmodel `tug.rom31_beam_coefficients.current_transverse_factor` (#8636), part of digitalmodel issue 7718. The inputs below are the FFG-7 hull draft of 4.389 m (UFC 4-159-03 Figure 4-11), the digitalmodel tug test ship, in twice its draft of water.

Prompt:

> A ship of 4.389 m draft lies alongside in 8.778 m of water. What is its beam current pressure factor C_CT by the Spanish port recommendations ROM?

Arguments:

```json
{
  "water_depth_m": 8.778,
  "draft_m": 4.389
}
```

Result:

```json
{
  "depth_draft_ratio": 2,
  "c_ct": 2.61,
  "c_ct_uncertainty": 0.1,
  "status": "assumed"
}
```

Warning: The Table 4.2 C_CT values and uncertainties are assumed pending verification.

At depth/draft 2.0 the assumed C_CT is 2.61 ± 0.10. Pass it as `c_ct` to `tug_rom31_beam_coefficients`.
