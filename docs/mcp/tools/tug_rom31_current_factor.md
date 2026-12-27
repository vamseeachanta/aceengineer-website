# `tug_rom31_current_factor`

`tug_rom31_current_factor` gives the beam current pressure factor C_CT of Puertos del Estado ROM 3.1-99 (Spanish edition, free from puertos.es) for a water depth and a ship draft, values and table numbers only. C_CT is read from the Table 4.2 graph on p. 134, digitised at 19 points from depth/draft 1.2 to 7.0 with a reading uncertainty at each point (±0.10 below 2.0, ±0.03 from 2.5 to 5.5); the tool interpolates linearly and returns the larger of the two bounding uncertainties. Beyond depth/draft 7.0 it returns the Table 4.2 text value 1.00 for deep water. Below 1.2 it returns no value, status `not established`: the text gives 6.00 at 1.00 but the graph reads above 6.4 at 1.07. From 5.8 to 7.0 the curve lies on the C_CT = 1 grid line, so the read is high. The output `c_ct` is the `c_ct` input of `tug_rom31_beam_coefficients`. It is a port of digitalmodel `tug.rom31_beam_coefficients.current_transverse_factor` (#7968), part of digitalmodel issue 7718. The inputs below are the FFG-7 hull draft of 4.389 m (UFC 4-159-03 Figure 4-11), the digitalmodel tug test ship, in twice its draft of water.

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
  "status": "digitised"
}
```

Warning: C_CT is read from the p. 134 graph, not tabulated in ROM 3.1-99; c_ct_uncertainty is the reading uncertainty.

At depth/draft 2.0 the ROM 3.1-99 beam current factor C_CT is 2.61 ± 0.10, read from the Table 4.2 graph; in deep water it would be 1.00. Pass it as `c_ct` to `tug_rom31_beam_coefficients`.
