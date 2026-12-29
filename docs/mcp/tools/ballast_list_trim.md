# `ballast_list_trim`

`ballast_list_trim` returns the list, trim, sinkage and end-draft change of a floater as a set of tanks fills, at each fill step given, by the small-weight method. `hydrostatics` gives the condition with every tank of the set empty: displacement, KG, TCG (+ starboard), KM_T, LCF from the aft perpendicular, MCT 1 m, tonnes per metre immersion and the length between perpendiculars. Each tank gives its capacity, density and centroid (`cx_m` from the aft perpendicular, `cy_m` + starboard, `cz_m` above the keel), and optionally the transverse and longitudinal second moments of its free surface, `i_t_m4` and `i_l_m4`. At each step the added weight w = f x capacity x density gives the sinkage w / TPM, the trim change -sum w (x - LCF) / MCT_eff (+ by the stern) and the list atan(TCG / GM), where GM = KM_T - KG - sum rho i_T / D and MCT_eff = MCT - sum rho i_L / L. The free-surface terms apply only at part-filled steps. The list is not established where GM <= 0, and the trim where MCT_eff <= 0. Hydrostatics are held at the reference draft and centroids are fixed; the centroid, free-surface and hydrostatic tables of the engine are not inputs of this tool. It is a port of digitalmodel `process_piping.floater_screen.ballast_list_trim`.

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

The 205 t of seawater sits 30 m forward of the LCF, so the trim change is -205 x 30 / 16,724.58 = -0.368 m (by the head): the forward draft rises 0.284 m and the aft draft falls 0.084 m around a sinkage of 0.100 m. TCG moves to 205 x 5 / 10,455 = 0.098 m and GM to 3.245 m, so the list is atan(0.098 / 3.245) = 1.73 degrees to starboard. The values are a small-weight estimate on assumed box-barge hydrostatics, not a published case.
