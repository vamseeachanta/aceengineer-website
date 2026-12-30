# `swab_surge_screen`

`swab_surge_screen` estimates the pressure change and equivalent mud weights when pulling pipe out or running it in. It gives the speed limit for each direction within the pore and fracture pressure window. It uses the calculations from digitalmodel `well.drilling.swab_surge.SwabSurge` (`evaluate` and `max_safe_trip_speed`).

## Example

> 5-in drill pipe (4.276-in ID, closed end) is tripped at 90 ft/min in an 8.5-in hole at 10,000 ft TVD with 12 ppg mud, PV 30 cP and YP 15 (field units). Pore pressure is 11 ppg and fracture pressure 13.5 ppg EMW. Give the swab and surge pressures and the fastest safe trip speeds.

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

### Result from the digitalmodel reference case

```json
{
  "effective_velocity_ft_min": 88.1190476190476,
  "pressure_psi": 250.34281524998113,
  "surge_emw_ppg": 12.481428490865348,
  "swab_emw_ppg": 11.518571509134652,
  "swab_limited_ft_min": 763.0753715212105,
  "surge_limited_ft_min": 1412.0460145906513,
  "governing_ft_min": 763.0753715212105
}
```

At 90 ft/min, the pressure change is 250.3 psi. The equivalent mud weight rises to 12.481 ppg when running in and falls to 11.519 ppg when pulling out. The pulling-out limit of 763.1 ft/min governs. The running-in limit of 1,412.0 ft/min exceeds the maximum speed the tool accepts as an input.

## How to read the limits

Each speed limit applies to one direction. The tool compares the swab pressure with the margin above pore pressure when pulling out, and the surge pressure with the margin below fracture pressure when running in. It applies no extra safety margin.

A zero `governing_ft_min` means at least one direction has no positive speed available. Check `swab_limited_ft_min` and `surge_limited_ft_min` separately. The warning names the direction when yield pressure alone uses up its margin. Only two zero limits rule out movement in both directions.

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

The tool uses Burkhardt's clinging constant and the steady laminar Bingham-plastic annular friction equation from digitalmodel. At rest the pressure change is zero. The hand check in `tests/js/mcp-tool-swab-surge-screen.test.js` uses the closed pipe above.

- Velocity factor = 0.45 + 25 / (8.5² − 25) ≈ 0.979101.
- Effective annular velocity = 90 × factor ≈ 88.119 ft/min.
- Pressure change = [30 × 88.119 / (59850 × 3.5²) + 15 / (200 × 3.5)] × 10,000 ≈ 36.057 + 214.286 = 250.343 psi.
- Equivalent mud weight change = 250.343 / (0.052 × 10,000) ≈ 0.481 ppg.

The model uses TVD for friction length. In a deviated well, with other model assumptions held constant, this gives a lower pressure change for moving pipe than using the longer measured depth. The comparison does not predict the error in field pressures.

The screen uses one pipe and hole size throughout. It omits acceleration, transient surge and gel breaking. It does not call the engine's `transient_pressure` method.

## Continual improvement

Check the screen against a published worked example when one with documented inputs becomes available.
