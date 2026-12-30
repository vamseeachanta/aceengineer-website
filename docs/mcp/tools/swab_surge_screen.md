# `swab_surge_screen`

`swab_surge_screen` returns the swab and surge pressure and the equivalent mud weights when pipe is pulled out of or run into a hole at a given speed, and the fastest pulling-out and running-in speeds that keep the bottom-hole pressure between the pore and fracture pressures. It is a port of digitalmodel `well.drilling.swab_surge.SwabSurge` (`evaluate` and `max_safe_trip_speed`; website #833).

Prompt:

> 5-in drill pipe (4.276-in ID, closed end) is tripped at 90 ft/min in an 8.5-in hole at 10,000 ft TVD with 12 ppg mud, PV 30 cP and YP 15 (field units). Pore pressure is 11 ppg and fracture pressure 13.5 ppg EMW. Give the swab and surge pressures and the fastest safe trip speeds.

Arguments:

```json
{
  "pipe_od_in": 5,
  "pipe_id_in": 4.276,
  "hole_diameter_in": 8.5,
  "mud_weight_ppg": 12,
  "tvd_ft": 10000,
  "plastic_viscosity_cp": 30,
  "yield_point_lbf_100ft2": 15,
  "trip_speed_ft_min": 90,
  "pore_pressure_emw_ppg": 11,
  "fracture_emw_ppg": 13.5
}
```

Result (digitalmodel main, the golden case):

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

In round figures: the effective annular mud velocity is 88.12 ft/min and the swab or surge pressure 250.3 psi, so the equivalent mud weight is 12.481 ppg running in and 11.519 ppg pulling out. The fastest speeds are 763.1 ft/min pulling out (swab against the 11 ppg pore pressure) and 1,412.0 ft/min running in (surge against the 13.5 ppg fracture pressure); the pulling-out speed governs.

Hand check, in `tests/js/mcp-tool-swab-surge-screen.test.js`: Kc + Dod^2 / (Dh^2 - Dod^2) = 0.45 + 25 / 47.25 = 0.979101; V_e = 90 x 0.979101 = 88.119 ft/min; dp = (30 x 88.119 / (59850 x 3.5^2) + 15 / (200 x 3.5)) x 10,000 = 36.057 + 214.286 = 250.343 psi; dEMW = 250.343 / (0.052 x 10,000) = 0.481 ppg. At the swab-limited speed the swab EMW equals the pore pressure, and at the surge-limited speed the surge EMW equals the fracture pressure.

Method: Burkhardt (1961) clinging constant for the effective annular mud velocity, V_e = Vp (Kc + displacement term), closed or open pipe; Bingham-plastic annular friction dp = [PV V_e / (59850 D_eq^2) + YP / (200 D_eq)] TVD with D_eq = Dh - Dod, as digitalmodel well.drilling.hydraulics. The safe speeds solve dp(Vp) = margin x 0.052 x TVD; a speed of 0 is returned when the yield-point term alone uses up the margin. Zero plastic viscosity is refused: the pressure would then not rise with speed, so there is no finite speed limit (digitalmodel returns 0 ft/min for it).

Limits: steady laminar flow only, with no acceleration pressure, transient (acoustic) surge or gel breaking; the friction length is the TVD, so in a deviated well the pressures are lower than a measured-depth calculation gives; one pipe and hole size over the whole depth; the clinging constant is the caller's (0.45 by default). The engine's `transient_pressure` is not ported. No published worked example is pinned yet.
