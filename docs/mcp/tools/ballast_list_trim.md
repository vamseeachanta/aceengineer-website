# `ballast_list_trim`

For the assumed box barge below, filling one tank adds 205 t. The barge lists 1.73° to starboard and trims 0.368 m by the head. Use this estimate only for small added weights and small angles. A result marked `estimate` does not establish that a large transfer is safe.

The tool calculates list, trim, sinkage and changes in end drafts at each fill step. It ports the fixed-centroid, fixed-inertia case of digitalmodel `process_piping.floater_screen.ballast_list_trim`. Hydrostatics stay at the reference draft. The engine's centroid, free-surface and hydrostatic tables are outside this screen.

## Inputs

Give finite JSON numbers in the units shown in the schema.

- `hydrostatics` describes the vessel with the selected tanks empty. Supply displacement, KG, TCG (positive to starboard), transverse KM, LCF, moment to change trim by one metre, tonnes per metre immersion and length between perpendiculars. Measure LCF from the aft perpendicular. Values from zero through the full length between perpendiculars are valid.
- `tanks` takes 1 to 20 tanks. Give positive capacity and density, with density at most 30 t/m³. Measure `cx_m` from the aft perpendicular, `cy_m` positive to starboard and `cz_m` above the keel. An optional `tank` label must contain a non-space character and fit in 40 characters. Omit it for a numbered label.
- For part-filled tanks, give the transverse and longitudinal second moments of the free surface in `i_t_m4` and `i_l_m4`. Omitting either leaves out that correction and produces a warning at part fill.
- `fill_fractions` takes 1 to 21 values from 0 to 1. Each value applies to every tank. The tool rejects negative fractions. It treats values within 4 × 2⁻⁵² of 0 or 1 as empty or full and rejects larger overshoots above 1.

## Method

Each tank adds weight w = fill fraction × capacity × density. Sinkage is total added weight divided by tonnes per metre immersion. Trim change is −Σw(x − LCF) / MCT_eff, positive by the stern. List is atan(TCG / GM), positive to starboard. At part fill, GM = KM_T − KG − Σρi_T / D and MCT_eff = MCT − Σρi_L / L. A nonpositive GM leaves list undetermined. A nonpositive MCT_eff leaves trim and both draft changes undetermined.

Prompt:

> A 100 m box barge of 10,250 t fills a 200 cubic metre seawater tank 80 m from the aft perpendicular and 5 m to starboard. What list and trim result?

Arguments:

```json
{
  "hydrostatics": {
    "displacement_t": 10250,
    "kg_m": 6,
    "tcg_m": 0,
    "km_t_m": 9.166666666666668,
    "lcf_m": 50,
    "mct_t_m_per_m": 16724.583333333332,
    "tonnes_per_m_immersion": 2050,
    "lbp_m": 100
  },
  "tanks": [
    {
      "tank": "fwd stbd",
      "capacity_m3": 200,
      "density_t_m3": 1.025,
      "cx_m": 80,
      "cy_m": 5,
      "cz_m": 2
    }
  ],
  "fill_fractions": [
    1
  ]
}
```

Result:

```json
{
  "tanks": [
    "fwd stbd"
  ],
  "steps": [
    {
      "fill_fraction": 1.0,
      "ballast_mass_t": 204.99999999999997,
      "displacement_t": 10455.0,
      "kg_m": 5.921568627450981,
      "tcg_m": 0.0980392156862745,
      "free_surface_correction_m": 0.0,
      "gm_t_m": 3.245098039215687,
      "free_surface_correction_long_m": 0.0,
      "mct_effective_t_m_per_m": 16724.583333333332,
      "sinkage_m": 0.09999999999999999,
      "mass_ratio": 0.019999999999999997,
      "trim_change_m": -0.36772216547497444,
      "trim_status": "estimate",
      "draft_change_aft_m": -0.08386108273748723,
      "draft_change_fwd_m": 0.2838610827374872,
      "list_deg": 1.730463961529385,
      "list_status": "estimate"
    }
  ]
}
```

The tank centre sits 30 m forward of the LCF. Trim changes by −205 × 30 / 16,724.58 = −0.368 m. With 0.100 m of sinkage, forward draft increases by 0.284 m and aft draft decreases by 0.084 m. TCG moves to 205 × 5 / 10,455 = 0.098 m and GM to 3.245 m, giving atan(0.098 / 3.245) = 1.73° to starboard. This hand calculation uses assumed box-barge hydrostatics.

## Continual improvement

Check the small-weight approximation against a published worked example and establish when a transfer needs displacement-dependent hydrostatics.
