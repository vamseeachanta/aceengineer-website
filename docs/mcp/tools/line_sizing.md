# `line_sizing`

`line_sizing` picks the smallest nominal pipe size (NPS) and schedule held in its ASME B36.10M table (the digitalmodel subset, not the full standard) whose bore keeps a liquid, gas or two-phase flow within the user's velocity limit and, for liquid and gas, within an optional pressure-drop budget. For two-phase flow the API RP 14E erosional velocity is a second limit. It returns the velocity, Reynolds number, friction factor and pressure drop of the chosen line. It is a screening check, not a piping design.

| Input | Unit | Meaning |
|---|---|---|
| `phase` | - | `liquid`, `gas` or `two_phase` |
| `flow_m3_s` | m3/s | Actual volume flow at inlet (gas) or mixture (two-phase) conditions, never standard volume |
| `density_kg_m3` | kg/m3 | Density at the flowing condition; the no-slip mixture density for two-phase |
| `viscosity_pa_s` | Pa s | Dynamic viscosity; required for liquid and gas |
| `length_m`, `roughness_m` | m | Line length and absolute wall roughness |
| `fittings_k` | - | Sum of fitting loss coefficients, default 0 |
| `elevation_change_m` | m | Rise from inlet to outlet, liquid only, default 0 |
| `inlet_pressure_pa_abs` | Pa | Absolute inlet pressure; required for gas |
| `erosional_c_us` | ft/s (lb/ft3)^0.5 | API RP 14E constant C in US customary units (C = Ve sqrt(ρ)); required for two-phase. Enter 100, not its SI equivalent 122 |
| `erosional_c_basis` | - | The reason C applies; required for two-phase |
| `velocity_limit_m_s` | m/s | The user's velocity limit for the service |
| `schedules` | - | Schedule labels to try, default ["40"]; "40", "SCH 40", "STD", "XS" and "XXS" are read as in digitalmodel. Schedule 10 is held only from NPS 14 and is refused while a smaller size is a candidate |
| `candidate_nps` | in | Sizes to try, default every catalogue size; a size with no held wall for the schedule is skipped, and the warnings name each skipped size below the choice |
| `maximum_pressure_drop_pa` | Pa | Pressure-drop budget; refused for two-phase |

Sizes are tried from the smallest; at each size the thinner tabulated schedule is tried first. Bore D = OD - 2 t. V = 4 Q / (π D²) and Re = ρ V D / μ. The Darcy friction factor is 64/Re below Re 2300, else Swamee and Jain (1976); Re 2300 to 5000 is marked transitional, ε/D above 0.01 and Re above 3e8 are refused. Δp = (f L / D + K) ρ V² / 2, plus ρ g Δz for liquid. Gas keeps the inlet density while Δp / p1 <= 0.10; above that the horizontal isothermal momentum equation is solved, and the outlet velocity is checked. In the inlet-density branch the line must still have a subcritical isothermal solution (a choked line is refused), and a pressure budget is checked against the integrated isothermal drop; both checks are added to digitalmodel. Two-phase gives the homogeneous velocity and Ve = 0.3048 C / sqrt(ρ / 16.01846); two-phase pressure drop is not calculated, though it can be large.

digitalmodel's `pressure_design` and `minimum_wall_m` options are not ported: check the wall of the chosen size separately. NPS 3½ XXS is held in the table, but its listing in B36.10M is not confirmed, so a reply that selects it carries a warning. The API RP 14E edition was not read here, so the reply carries the edition basis "not established".

Prompt:

> Water of density 998 kg per cubic metre and viscosity 0.001 Pa s flows at 0.01 cubic metres per second through 100 m of steel pipe with roughness 0.000045 m. Which nominal size keeps the velocity within 3.048 m/s, and what is the pressure drop?

Arguments:

```json
{
  "phase": "liquid",
  "flow_m3_s": 0.01,
  "density_kg_m3": 998,
  "viscosity_pa_s": 0.001,
  "length_m": 100,
  "roughness_m": 0.000045,
  "velocity_limit_m_s": 3.048
}
```

Result:

```json
{
  "nps": 3,
  "schedule": "40",
  "inner_diameter_m": 0.07792719999999999,
  "wall_thickness_m": 0.0054864,
  "velocity_m_s": 2.0966791421711797,
  "reynolds": 163061.55817810632,
  "regime": "turbulent",
  "friction_factor": 0.019682984767053487,
  "pressure_drop_pa": 55407.222468312764,
  "outlet_pressure_pa_abs": null,
  "flow_method": "darcy_weisbach",
  "velocity_limit_m_s": 3.048,
  "erosional_velocity_m_s": null
}
```
