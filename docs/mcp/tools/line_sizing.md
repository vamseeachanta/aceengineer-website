# `line_sizing`

`line_sizing` selects the smallest nominal pipe size (NPS) and schedule in digitalmodel's ASME B36.10M subset that meet the user's velocity limit. Liquid and gas lines can also have a pressure-drop budget. For gas, the integrated isothermal outlet pressure governs both limits. For two-phase flow, the API RP 14E erosional velocity is a second velocity limit. Use this result for screening only.

## Inputs

Supply finite JSON numbers. Flow, density, viscosity, inlet pressure, C, velocity limit, candidate sizes and pressure budget must be positive when supplied. Length, roughness and fitting loss may be zero. Elevation is signed for liquids and must be zero for gas. Omit unused optional fields. The endpoint reads plain-number text such as "0.01" as that number. Nulls, booleans, objects and other text in numeric fields are refused.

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
| `erosional_c_basis` | - | Explain the choice of C in words, up to 300 characters. Required for two-phase |
| `velocity_limit_m_s` | m/s | The user's velocity limit for the service |
| `schedules` | - | One to 12 labels of up to 12 characters each, default ["40"]. Use schedule numbers such as "40", "SCH40" or "SCH 40", or "STD", "XS" or "XXS". Schedule 10 is held only for NPS 14 to 36 and refused if any candidate is below NPS 14 |
| `candidate_nps` | in | One to 60 sizes, default every catalogue size. Warnings list the first ten size and schedule pairs skipped for a missing wall and count the rest |
| `maximum_pressure_drop_pa` | Pa | Pressure-drop budget; refused for two-phase |

## Method and limits

The search starts with the smallest size and tries the thinnest available wall first. Bore D = OD − 2t and V = 4Q/(πD²). For liquid and gas, Re = ρVD/μ. The Darcy friction factor is 64/Re below Re 2300 and follows Swamee and Jain (1976) otherwise. The tool flags 2300 ≤ Re < 5000 as transitional and refuses ε/D above 0.01 or Re above 3 × 10⁸. That upper Re bound is a digitalmodel screening assumption. The [Fluids reference](https://fluids.readthedocs.io/fluids.friction.html#fluids.friction.Swamee_Jain_1976) gives 10⁸.

For resistance R = fL/D + K, the inlet-density drop is Δp₀ = RρV²/2. Liquid pressure drop also includes ρgΔz.

For horizontal gas at constant temperature and compressibility factor, solve the [isothermal momentum equation](https://fluids.readthedocs.io/fluids.compressible.html#fluids.compressible.isothermal_gas) for the subcritical outlet pressure p₂. With inlet velocity V₁ and mass flux G = ρ₁V₁, the equation is p₁² − p₂² = G²(p₁/ρ₁)(R + 2 ln(p₁/p₂)). A candidate without a subcritical solution is refused. Fitting losses are distributed along the line, so local choking at a fitting is outside this screen.

Both gas branches report and check `velocity_m_s` = V₁p₁/p₂ and compare p₁ − p₂ with any pressure budget. The 10% switch determines only what the two pressure fields report.

| `flow_method` | Condition | `pressure_drop_pa` | `outlet_pressure_pa_abs` |
|---|---|---|---|
| `inlet_density` | Δp₀/p₁ ≤ 0.10 | Δp₀ (estimate) | p₁ − Δp₀ (estimate) |
| `isothermal` | Δp₀/p₁ > 0.10 | p₁ − p₂ | p₂ |

For `inlet_density`, a warning gives the integrated drop to the nearest pascal, even without a budget. The checks use unrounded values. The pinned digitalmodel version uses the estimated outlet pressure for velocity on this branch, so it can select a smaller line.

Two-phase flow uses the homogeneous velocity and Ve = 0.3048 C / sqrt(ρ / 16.01846). The tool leaves Reynolds number, friction factor and pressure drop uncalculated. Two-phase pressure loss can be large.

The [SwRI study for MMS](https://www.bsee.gov/sites/bsee.gov/files/tap-technical-assessment-program/131ae.pdf) gives the erosional velocity formula on PDF page 8 and identifies API RP 14E section 2.5(a) on PDF page 11. The tool omits the unconfirmed API equation number. Its edition basis remains "not established".

Check wall adequacy separately. This tool omits digitalmodel's `pressure_design` and `minimum_wall_m` options. Dimensions follow digitalmodel. The full licensed B36.10M table was unavailable and NPS 3½ XXS carries a warning about its unconfirmed listing.

## Worked example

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

## Continual improvement

Recheck the short-line gas comparison when digitalmodel changes its outlet velocity calculation. Verify the API equation number and pipe dimensions against the licensed editions when available.
