# Deckhand candidates for wet tows and drilling

Start with [free drift to a hazard](drift_to_hazard.md). The time available
after a line parts can rule out a recovery plan even when the tugs have enough
pull. The inputs are observable or explicitly supplied, and the result can be
checked by vector addition. The [circulation time and equivalent circulating
density (ECD) draft](circulation_time_and_ecd.md) covers the first drilling screen.

Each tool should require a consistent unit system, name the units on every
numeric field, refuse missing or nonfinite inputs, and return the method,
source, assumptions, limits, warnings and provisional review. A missing basis
for a conclusion means **not established**. Give the shared notice verbatim.

**Screening result. Verify with a qualified engineer before use.**

## Wet tow after parting

[digitalmodel #5503](https://github.com/vamseeachanta/digitalmodel/pull/5503) adds
[tug.jackup_wet_tow](https://github.com/vamseeachanta/digitalmodel/blob/9a662ea0d3ef6a3d1e1022f7bb9cc93ef431f130/src/digitalmodel/tug/jackup_wet_tow.py).

| Calculation | Recommendation and reason | Inputs, checks and limits |
|---|---|---|
| `drift_to_hazard` | Draft now. A deadline is useful independently of tug choice. | Current, wind and independent wave drift in m/s, wind factor and positive along-track distance in m. Warn on cancellation. No credit for restraint. |
| `compare_wet_tow` and transit/hold pull | Defer the combined choice until the recovery, line and stability inputs can be reviewed together. The existing `bollard_pull_required` covers stationary hold only. | Require hull areas, forcing, route, speed, efficiencies, continuous pull per tug, both lines, arrest times, drift and forecast. Compare one tug with two identical independent tugs. Require control strictly before contact, adequate surviving pull and separate intact and damaged stability evidence. With missing stability evidence the choice is not established. |
| `line_check` | Include separately for main and emergency gear in that comparison. The current `towline_load` covers a different gear minimum. | Require rated pull and breaking load in tf, amplification, payout in m, submerged weight in N/m and axial rigidity in kN. Report class load margin and tangent stiffness separately. The level free catenary excludes seabed contact and dynamic response. |
| `weather_window` | Extend the existing weather workflow when joint wind and wave coverage is needed. A second wave-only tool would duplicate it. | Require paired wind and wave intervals, positive step, both limits and reduction factors, transit time from distance and speed, and nonnegative contingency. A gap breaks a window. Report first start and duration margin, with no departure approval. |

The engine identifies DNV-ST-N001 (December 2023) §§2.6 and 11.12–11.13
for forecast and towing context, DNVGL-RU-SHIP (July 2020) Pt.5 Ch.10 Sec.11
[3.6.3] for the class check and the 2009 MODU Code §§3.2.4.1 and 3.4.2 for
the stability basis. The model does not calculate stability.

## Rig-site calculations

[digitalmodel #5502](https://github.com/vamseeachanta/digitalmodel/pull/5502) adds
[well.drilling.rig_calcs and worked examples](https://github.com/vamseeachanta/digitalmodel/blob/59d4a817607bc91fb3e852a58356cd2cd69dc93b/docs/domains/drilling/rig-site-calculators.md).
Keep field and SI cases separate. The paired units below follow that draft.

| Calculation | Recommendation and reason | Inputs, checks and limits |
|---|---|---|
| `circulation_times` | Draft with `ecd`. Distinguish bottoms-up from arrival at the sample point, in strokes and minutes. | Positive pipe and annulus volumes, delivery per stroke and strokes/min, nonnegative return volume. Use bbl or m³ throughout. Warn that fluid transit excludes losses and cuttings slip. |
| `pump_output`, `flow_from_spm` | Add as a pump tool feeding circulation. Allow known delivered volume per stroke in place of geometry. | Liner, stroke and duplex rod in in or mm, pump type, efficiency fraction and strokes/min. Check rod fits and matches type. Zero rate gives no flow. Actual efficiency is not established without pump data. |
| `system_volumes`, pipe, open-hole and annular capacity, open/closed displacement | Group by section to catch geometry errors before lag calculations. | Positive measured lengths in ft or m. Require hole diameter > pipe OD > ID in in or mm, washout multiplier ≥ 1 and nonnegative surface volume. Nominal diameters do not establish actual washout. |
| `ecd`, `hydrostatic_pressure`, `pressure_gradient`, `equivalent_mud_weight` | The circulation draft covers ECD. Defer static and inverse pressure calculations. The same true vertical depth governs each. | Positive TVD in ft or m, density in ppg or kg/m³ and annular loss or gauge pressure in psi or kPa as applicable. Refuse negative losses. State the rounded field coefficient 0.052 versus SI gravity 9.80665 m/s². No fracture or well-control verdict. |
| `bit_rpm`, `motor_torque` | Defer until callers can supply motor data. The example curve cannot establish performance. | Rotary rpm, flow and rev per matching volume, differential pressure and a strictly ordered pressure–torque table. Refuse extrapolation. Warn that motor slip is unmodelled. |
| `project_slide`, `inverse_slide` | Defer together. Single-arc geometry is useful for checking a plan, but motor yield and directional uncertainty dominate field use. | Survey station, angle conventions, yield in degrees per 100 ft or 30 m, toolface and length or target direction. Reject ambiguous half turns. No steering or collision clearance. |
| `to_si`, `from_si` | Keep as conversion helpers. They add no independent engineering decision. | Require the named unit and preserve the distinction between unit conversion and a rounded field formula. |

For pump, volume and lag methods the draft cites *Fluid Facts Engineering
Handbook*, chapter 5 (assumed: chapter number from the engine docstring, not
checked against a publisher copy). Pressure methods cite Bourgoyne et al., *Applied
Drilling Engineering*, chapter 4. Motor methods cite *Navi-Drill Motor
Handbook*, 13th edition. Survey geometry follows Sawaryn and Thorogood,
[SPE 84246](https://doi.org/10.2118/84246-PA).
