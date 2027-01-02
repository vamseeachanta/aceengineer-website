# `swab_surge_screen`

`swab_surge_screen` estimates the pressure change and equivalent mud weights when pulling pipe out or running it in. It gives the speed limit for each direction within the pore and fracture pressure window, capped at the speed where the annular flow leaves laminar. It uses the calculations from digitalmodel `well.drilling.swab_surge.SwabSurge` (`evaluate` and `max_safe_trip_speed`) and caps the limits at the laminar critical trip speed. The engine has had the same check since digitalmodel [`c264f79061`](https://github.com/vamseeachanta/digitalmodel/commit/c264f79061330ac9e890d90b6e57b2e705bdb3e6) (digitalmodel#9890, 2 Jan 2027, part of [digitalmodel#9683](https://github.com/vamseeachanta/digitalmodel/issues/9683)); the tool applies the cap with its own constants (see Flow regime).

## Example

> 5-in drill pipe (4.276-in ID, closed end) is tripped at 90 ft/min in an 8.5-in hole at 10,000 ft TVD with 12 ppg mud, PV 30 cP and YP 15 (field units). Pore pressure is 11 ppg and fracture pressure 13.5 ppg EMW. Give the swab and surge pressures and the trip speed limits.

### Inputs

```json
{
  "pipe_od_in": 5,
  "pipe_id_in": 4.276,
  "hole_diameter_in": 8.5,
  "mud_density_ppg": 12,
  "tvd_ft": 10000,
  "plastic_viscosity_cp": 30,
  "yield_point_lbf_100ft2": 15,
  "trip_speed_ft_min": 90,
  "pore_pressure_emw_ppg": 11,
  "fracture_emw_ppg": 13.5
}
```

### Result

The first four values are digitalmodel's. The speed limits are digitalmodel's laminar limits capped at the laminar critical trip speed, worked by hand below.

```json
{
  "effective_velocity_ft_min": 88.1190476190476,
  "pressure_psi": 250.34281524998113,
  "surge_emw_ppg": 12.481428490865348,
  "swab_emw_ppg": 11.518571509134652,
  "swab_limited_ft_min": 285.02723686620647,
  "surge_limited_ft_min": 285.02723686620647,
  "governing_ft_min": 285.02723686620647,
  "laminar_critical_trip_speed_ft_min": 285.02723686620647
}
```

Warning: The laminar pulling-out (swab) limit 763.1 ft/min lies in turbulent flow, so it is capped at the laminar critical trip speed 285.0 ft/min, where the annular Reynolds number reaches 2100 (criterion assumed). Above that speed the laminar friction under-predicts the pressure.

Warning: The laminar running-in (surge) limit 1412.0 ft/min lies in turbulent flow, so it is capped at the laminar critical trip speed 285.0 ft/min, where the annular Reynolds number reaches 2100 (criterion assumed). Above that speed the laminar friction under-predicts the pressure.

At 90 ft/min, the pressure change is 250.3 psi. The equivalent mud weight rises to 12.481 ppg when running in and falls to 11.519 ppg when pulling out. The laminar algebra gives 763.1 ft/min pulling out and 1,412.0 ft/min running in, but both lie in turbulent flow, where the laminar friction under-predicts the pressure. Both limits are therefore capped at the laminar critical trip speed of 285.0 ft/min, and the tool warns about each cap.

## How to read the limits

Each speed limit applies to one direction. The tool compares the swab pressure with the margin above pore pressure when pulling out, and the surge pressure with the margin below fracture pressure when running in. It applies no extra safety margin. Each limit is at most the laminar critical trip speed.

With the mud weight at or below the pore pressure, the well is underbalanced at rest. The swab limit is 0 and the running-in limit compares only against the fracture pressure, so the window is not kept. The warning says so.

A zero `governing_ft_min` means at least one direction has no positive speed available. Check `swab_limited_ft_min` and `surge_limited_ft_min` separately. The warning names the direction when yield pressure alone uses up its margin. Only two zero limits rule out movement in both directions.

## Flow regime

The friction equation is laminar. The tool computes the annular Reynolds number with the Bingham apparent viscosity and the hydraulic diameter D = Dh − Dod:

Re = 927.687 ρ V D / (PV + 4.987527 YP D / V), with ρ in ppg, V = V_e / 60 in ft/s, D in inches, PV in cP and YP in lbf/100 ft².

The constants come from the SI form ρ V D / (PV + YP D / (8 V)): 119.826427 × 0.3048 × 0.0254 / 0.001 = 927.687 and 0.478802589 × 0.0254 / (8 × 0.3048) × 1000 = 4.987527. The flow is taken as laminar up to Re = 2,100. The apparent-viscosity form and the 2,100 criterion are assumed; they are not taken from a standard. The engine cites Bourgoyne et al., Applied Drilling Engineering (1986), sec. 4.6, for its laminar term. That text was not checked for this page (unconfirmed); its annular Reynolds number and critical value may differ from the ones above.

Setting Re = 2,100 gives a quadratic in V. For the example: 38,962.84 V² − 63,000 V − 549,874.8 = 0, so V = 4.651172 ft/s, V_e = 279.070 ft/min and the pipe speed is 279.070 / 0.979101 = 285.027 ft/min.

- A speed limit whose laminar value lies above the critical trip speed is capped at it, with a warning.
- A trip speed above the critical trip speed gets a warning that the pressures, the EMW values and the kick and loss checks are not conservative. At 600 ft/min in the example, Re is about 6,723.
- Turbulent flow raises the pressure above the laminar result. The tool does not compute turbulent friction.

Since digitalmodel `c264f79061` the engine has the same check (`SwabSurge.flow_regime`, `critical_trip_speed` and the capped `*_screened_ft_min` limits of `max_safe_trip_speed`), also with Re = 2,100 marked assumed. The engine writes the yield term as (59850 / 200) YP D / V_e = 299.25 YP D / V_e with V_e in ft/min; the tool's SI-derived term is 4.987527 × 60 = 299.2516. The critical trip speeds therefore differ by about 2 parts in a million (example: engine 285.0266, tool 285.0272 ft/min). The parity cases compare the engine's laminar limits, not its capped ones.

## Input ranges

Supply finite numbers in the units shown. Only the last two inputs have defaults.

| Input | Range |
| --- | --- |
| Pipe and hole diameters | 0 < pipe ID < pipe OD < hole diameter ≤ 40 in |
| Mud density | Above 0 through 30 ppg |
| Pore and fracture pressures | 0 < pore pressure < fracture pressure ≤ 30 ppg EMW |
| True vertical depth (TVD) | Above 0 through 40,000 ft |
| Plastic viscosity (PV) | Above 0 through 200 cP |
| Yield point (YP) | 0 through 200 lbf/100 ft² |
| Trip speed | 0 through 1,000 ft/min |
| Clinging constant (Kc) | 0 through 1, default 0.45 |
| Pipe end | `closed` (default) or `open` |

Zero PV would make friction pressure independent of speed for moving pipe. The tool also refuses a pressure slope that rounds to zero or overflows.

## Method and hand check

The tool uses Burkhardt's clinging constant and the steady laminar Bingham-plastic annular friction equation from digitalmodel, with the flow-regime cap above. At rest the pressure change is zero. The hand check in `tests/js/mcp-tool-swab-surge-screen.test.js` uses the closed pipe above.

- Velocity factor = 0.45 + 25 / (8.5² − 25) ≈ 0.979101.
- Effective annular velocity = 90 × factor ≈ 88.119 ft/min.
- Pressure change = [30 × 88.119 / (59850 × 3.5²) + 15 / (200 × 3.5)] × 10,000 ≈ 36.057 + 214.286 = 250.343 psi.
- Equivalent mud weight change = 250.343 / (0.052 × 10,000) ≈ 0.481 ppg.

The model uses TVD for friction length. In a deviated well, with other model assumptions held constant, this gives a lower pressure change for moving pipe than using the longer measured depth. The comparison does not predict the error in field pressures.

The screen uses one pipe and hole size throughout. It omits acceleration, transient surge and gel breaking. It does not call the engine's `transient_pressure` method.

## Continual improvement

Check the screen against a published worked example when one with documented inputs becomes available.
