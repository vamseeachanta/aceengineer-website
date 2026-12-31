# `wellbore_hydraulics`

`wellbore_hydraulics` screens one pipe-in-hole section. It returns annular velocity, laminar Bingham-plastic annular friction loss over the measured depth, equivalent circulating density (ECD) at the true vertical depth and the capped ratio to the assumed 120 ft/min cleaning velocity.

**Cuttings transport efficiency is unknown.** A ratio of 1 means only that annular velocity reached or exceeded the assumed threshold. The model omits the downward slip velocity needed to estimate transport efficiency [as defined in Applied Sciences, section 3, equations 1–2](https://www.mdpi.com/2076-3417/13/11/6464).

All eight inputs must be finite JSON numbers. The pipe outside diameter must be smaller than the hole diameter. Measured depth must be at least the true vertical depth (TVD).

| Input | Unit | Accepted range | Meaning |
|---|---|---|---|
| `pipe_od_in` | in | (0, 48] | Pipe outside diameter |
| `hole_in` | in | (0, 60] | Hole or casing inside diameter |
| `mud_ppg` | ppg | (0, 30] | Static mud weight |
| `flow_gpm` | gal/min | [0, 5000] | Pump flow rate |
| `tvd_ft` | ft | (0, 40000] | True vertical depth for ECD |
| `measured_depth_ft` | ft | (0, 60000] | Flow length along the hole |
| `pv_cp` | cP | [0, 500] | Plastic viscosity |
| `yp_lbf_100ft2` | lbf/100 ft² | [0, 500] | Yield point |

## Method

- AV = 24.51 q / (D_h² − D_p²) ft/min.
- With circulation, dp/dL = PV AV / (59850 D_eq²) + YP / (200 D_eq) psi/ft, where D_eq = D_h − D_p. Multiply by measured depth for annular loss dp. At zero flow the loss is zero.
- ECD = MW + dp / (0.052 TVD).
- `capped_cleaning_velocity_ratio` = min(AV / 120, 1) with AV in ft/min. The engine gives no source for its assumed water-based mud threshold. The tool warns below 120 ft/min and also warns when there is no circulation.

The laminar formula is applied without a flow-regime check. Turbulent flow, string bore and bit losses, cuttings load, pipe rotation and eccentricity are excluded. The tool ports digitalmodel `well.drilling.hydraulics.WellboreHydraulics`, which names Bourgoyne et al. (1986), ch. 4, and API RP 13D without confirmed editions or clauses, so the reply carries no `edition_basis`.

Prompt:

> Mud of 10 ppg with a plastic viscosity of 20 cP and a yield point of 15 lbf per hundred square feet circulates at 400 gal/min up an 8.5 in hole around 5 in pipe, 10,000 ft deep and vertical. Give the annular pressure loss, ECD and the capped ratio of annular velocity to the assumed cleaning velocity.

Arguments:

```json
{
  "pipe_od_in": 5,
  "hole_in": 8.5,
  "mud_ppg": 10,
  "flow_gpm": 400,
  "tvd_ft": 10000,
  "measured_depth_ft": 10000,
  "pv_cp": 20,
  "yp_lbf_100ft2": 15
}
```

Result:

```json
{
  "annular_velocity_ft_min": 207.4920634920635,
  "annular_loss_psi": 270.88764455139574,
  "ecd_ppg": 10.520937777983454,
  "capped_cleaning_velocity_ratio": 1
}
```

## Continual improvement

Verify the cleaning threshold against published data and check the flow regime before extending the model beyond laminar flow.
