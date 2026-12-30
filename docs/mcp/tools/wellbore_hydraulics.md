# `wellbore_hydraulics`

`wellbore_hydraulics` screens the annular hydraulics of one pipe-in-hole section: the annular velocity, the laminar Bingham-plastic annular friction loss over the measured depth, the equivalent circulating density at the vertical depth and a cuttings transport ratio. It is a screening check, not a hydraulics programme.

| Input | Unit | Meaning |
|---|---|---|
| `pipe_od_in`, `hole_in` | in | Pipe outside diameter and hole (or casing inside) diameter |
| `mud_ppg` | ppg | Static mud weight |
| `flow_gpm` | gal/min | Pump flow rate; 0 for no circulation |
| `tvd_ft` | ft | True vertical depth, for ECD |
| `measured_depth_ft` | ft | Flow length along the hole, not less than TVD |
| `pv_cp`, `yp_lbf_100ft2` | cP, lbf/100 ft² | Bingham-plastic viscosity and yield point |

Every input is required and none has a default.

- AV = 24.51 q / (D_h² - D_p²) ft/min;
- dp/dL = PV AV / (59850 D_eq²) + YP / (200 D_eq) psi/ft with D_eq = D_h - D_p (slot flow with gap D_eq/2), times the measured depth;
- ECD = MW + dp / (0.052 TVD);
- cuttings transport ratio = min(AV / 120 ft/min, 1). The 120 ft/min water-based-mud figure is the engine's and has no cited source, so the tool warns below it rather than judging the hole clean.

The laminar formula is applied without a flow-regime check. Turbulent flow, string bore and bit losses, cuttings load, pipe rotation and eccentricity are excluded. The tool ports digitalmodel `well.drilling.hydraulics.WellboreHydraulics`, which names Bourgoyne et al. (1986), ch. 4, and API RP 13D without confirmed editions or clauses, so the reply carries no `edition_basis`.

Prompt:

> Mud of 10 ppg with a plastic viscosity of 20 cP and a yield point of 15 lbf per hundred square feet circulates at 400 gal/min up an 8.5 in hole around 5 in pipe, 10,000 ft deep and vertical. What are the annular pressure loss and the ECD, and is the annular velocity enough to clean the hole?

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
  "cuttings_transport_ratio": 1
}
```
