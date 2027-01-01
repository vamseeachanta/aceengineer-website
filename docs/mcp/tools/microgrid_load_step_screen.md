# `microgrid_load_step_screen`

`microgrid_load_step_screen` gives the frequency response of an islanded system to a sudden load step. It uses an aggregate single-machine model in per unit on the system base: the swing equation 2H dx/dt = dPm - dPL - D x (Kundur, Power System Stability and Control, 1994, section 3.9) and a droop governor with one time constant, Tg dPm/dt = -dPm - x / R (section 11.1). It returns the initial rate of change of frequency -dPL / (2H) f0, the steady-state deviation -dPL / (D + 1/R) f0, the nadir and its time from the exact step response of 2H Tg s^2 + (2H + D Tg) s + (D + 1/R), the time after which the response stays within 2 % of the steady state, and the load shed needed to keep steady governor demand within reserve and meet any RoCoF limit. A nadir limit also requires the retained step to keep peak governor demand within reserve and frequency above or at the limit. If governor demand exceeds reserve, the nadir verdict for the original step remains null. With Tg, `load_shed_required_mw` sizes the reduction that keeps the retained step within the linear model. Without Tg and with a nadir limit, `load_shed_required_mw` is null and `load_shed_lower_bound_mw` accounts for steady frequency, reserve and any RoCoF limit. It is a port of digitalmodel `power.generation_screens.microgrid_load_step_screen`, part of digitalmodel issue 8065. Not established: frequency and RoCoF limits (IEEE 1547, NERC and island rules are not held; the limits come from the caller with their source), and the nadir and settling time when no governor time constant is given. The model is linear: the governor output is not capped at the reserve, and turbine or engine dynamics beyond Tg, inverter-based resources, voltage-dependent load and protection are not modelled. The inputs below are a synthetic island chosen for hand arithmetic.

The report checks the saved result against a fresh calculation with the same unit checks as the server. For example, at 0.5 % droop the server warns about the units and returns `null` for each passing verdict. The report shows the measurements and the warning. A failing verdict stays `false`.

The result must contain the same fields, including explicit `null` values. Verdicts must match exactly and numbers must match within a relative tolerance of 1e-9. If a saved result differs, recalculate the load step and save the new reply before generating the report.

The Kundur section numbers come from digitalmodel and remain unconfirmed against the original edition.

Prompt:

> An islanded 100 MVA system with an aggregate inertia constant of 5 s, 5 % droop and a 0.5 s governor time constant takes a 10 MW load step with 20 MW of spinning reserve. What are the initial RoCoF, the frequency nadir and the settling time?

Arguments:

```json
{
  "inertia_constant_h_s": 5,
  "droop_pct": 5,
  "system_mva": 100,
  "step_load_mw": 10,
  "spinning_reserve_mw": 20,
  "governor_time_constant_s": 0.5
}
```

Result:

```json
{
  "per_unit_step": 0.1,
  "nominal_frequency_hz": 60,
  "rocof_hz_per_s": -0.6,
  "rocof_within_limit": null,
  "steady_state_deviation_hz": -0.3,
  "steady_state_frequency_hz": 59.7,
  "frequency_nadir_deviation_hz": -0.38953081775768245,
  "frequency_nadir_hz": 59.61046918224232,
  "time_to_nadir_s": 1.2091995761561452,
  "damping_ratio": 0.5,
  "natural_frequency_rad_s": 2,
  "settling_time_s": 4.055864041654037,
  "settling_band_pct": 2,
  "nadir_within_limit": null,
  "load_shed_required_mw": 0
}
```

Warning: no frequency or RoCoF limit given: limits are not held here; give the values from the governing interconnection or island rule
Warning: linear aggregate model: governor output not capped at the reserve; engine or turbine dynamics beyond Tg, inverter resources and protection not modelled

The step is 10 / 100 = 0.1 pu. The initial RoCoF is -0.1 / (2 x 5) x 60 = -0.6 Hz/s, and the steady state is -0.1 / (1 / 0.05) x 60 = -0.3 Hz, so the frequency settles at 59.7 Hz. With a2 = 2 x 5 x 0.5 = 5, a1 = 2 x 5 = 10 and a0 = 1 / 0.05 = 20, the natural frequency is sqrt(20 / 5) = 2 rad/s and the damping ratio 10 / (2 sqrt(100)) = 0.5. The response overshoots the steady state to a nadir of 59.610 Hz at 1.209 s and stays within 2 % of the final deviation after 4.056 s. The 10 MW step is within the 20 MW reserve, so no load shed is needed; no frequency limit was given, so none is judged.

## Continual improvement

Compare the predicted nadir near the reserve limit with a dynamic model that caps governor output.
