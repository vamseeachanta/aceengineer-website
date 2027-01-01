# `nodal_analysis`

The gas-free example below flows at **835.546 bbl/d** with a flowing bottom-hole pressure of **3164.454 psi**. The tool finds where the inflow curve (IPR) meets the tubing outflow curve (VLP). Use the result for screening.

## Inputs and limits

Supply finite numbers in the stated units. The MCP server also reads plain numeric text. Direct calls to `crossCheck` and `compute` require a JSON object with numeric values for all supplied fields except `ipr_model`. Both check the following limits.

- Reservoir pressure (psi), absolute wellhead pressure (psia), tubing inside diameter (in), oil gravity (°API), gas specific gravity and mean temperature (°F) must be positive.
- True vertical depth must be positive and at most 40000 ft. Tubing roughness (in) and gas-oil ratio (scf/STB) must be nonnegative.
- Water cut is a fraction from 0 to 1 inclusive, subject to the Vogel limit below. Select one inflow model and supply only its positive parameters.

| `ipr_model` | Required parameters | Application |
|---|---|---|
| `linear` | `pi_bopd_psi` | Linear productivity index above the bubble point |
| `vogel` | `qmax_bopd` | Gross liquid rate at zero flowing bottom-hole pressure, with `watercut < 1` |
| `fetkovich` | `c_coeff`, `n_exponent` | Coefficient and exponent of the squared-pressure inflow equation |

Vogel (1968, Eq. 1, pp. 88 and 91) uses oil rate for solution-gas drive at or below the bubble point and excludes simultaneous oil, gas and water flow. **With produced water, this tool extrapolates beyond the published scope.** It assumes the same water cut at every rate. Enter `qmax_bopd` as oil plus water at that cut. The returned `q_bopd` is also gross liquid. At zero water cut these rates equal oil rates. An all-water Vogel call is refused because it has no oil production.

The optional `test_quality_score` runs from 0 to 100. The rate band is fixed by class. Scores below 50 give Red (±30%), scores from 50 to below 80 or an omitted score give Amber (±15%), and scores from 80 give Green (±5%).

## Method

The tool ports digitalmodel's `NodalSolver.solve` and `simplified_homogeneous_pwf`. The traverse uses one average pressure, in-situ gas volume with z = 0.85, liquid holdup max(lambda, lambda^0.85), viscosity 2 cP and the Churchill (1977) friction factor. At high gas-oil ratios and rates, raising wellhead pressure can raise the predicted rate. The tool omits composite inflow and Vogel test-point calibration.

Let AOF be the inflow rate at zero flowing pressure and `H = min(10000, 1.1 * AOF)`, in bbl/d. The initial bracket for Brent's method is `[min(1e-10, H/2), H]`. If the endpoint residuals have the same sign, the solver scans from 10 bbl/d while the trial rate is below `trunc(H)`, in steps of `max(1, trunc(H/20))` bbl/d. It refuses the well if it finds no sign change.

At an AOF of 3000 bbl/d, H is 3300 and the scan advances by 165 bbl/d. At an AOF of 40000 bbl/d, the ceiling limits H to 10000 and the step to 500 bbl/d.

## Gas-free linear example

> An oil well has a reservoir pressure of 4000 psi and a linear productivity index of 1 bbl/d/psi. It produces gas-free 35 degAPI oil (GOR 0 scf/STB, water cut 0, gas gravity 0.65) up 8000 ft of 2.441 in tubing with roughness 0.0006 in and a mean temperature of 150 degF, against 200 psia at the wellhead. What are the operating rate and the flowing bottom-hole pressure?

### Arguments

```json
{
  "ipr_model": "linear",
  "pr_psi": 4000,
  "pi_bopd_psi": 1,
  "depth_ft": 8000,
  "tubing_id_in": 2.441,
  "roughness_in": 0.0006,
  "oil_api": 35,
  "gas_gravity": 0.65,
  "temp_f": 150,
  "watercut": 0,
  "gor_scf_bbl": 0,
  "whp_psi": 200
}
```

### Result

```json
{
  "q_bopd": 835.5455566454859,
  "pwf_psi": 3164.454443354514,
  "q_low_bopd": 710.213723148663,
  "q_high_bopd": 960.8773901423087,
  "confidence": "Amber",
  "q_uncertainty_fraction": 0.15,
  "q_liquid_bopd": 835.5455566454859,
  "aof_bopd": 4000,
  "drawdown_psi": 835.5455566454862,
  "mixture_density_lb_ft3": 53.03063063063063,
  "liquid_holdup": 1,
  "mixture_velocity_ft_s": 1.6708720874485286,
  "friction_factor": 0.029135927367652605
}
```

Warning: The outflow curve is a simplified homogeneous traverse, not Hagedorn-Brown, Beggs-Brill or any published correlation: one average-pressure step, holdup = lambda^0.85, z = 0.85, viscosity 2 cP, fresh water 62.4 lb/ft3. Use it for screening, not for design.

Warning: The rate band (+/- 15 %) is a fixed band from the test quality class (Amber), not a computed uncertainty.

Warning: A linear PI holds only above the bubble point; check that the flowing pressure stays above it.

### Independent check

Using the unrounded oil density gives a static bottom-hole pressure of `200 + (141.5 / 166.5 × 62.4) × 8000 / 144 = 3146.146 psi`. Friction adds 18.308 psi. With PI equal to 1, the rate in bbl/d is numerically `4000 − Pwf`. Using Swamee-Jain friction gives 835.560571 bbl/d, 0.015014 bbl/d above the tool result.

Lowering only the reservoir pressure to 3000 psi leaves it below the static bottom-hole pressure even before friction. The tool refuses this nonflowing well.

The tool generated the golden cases. Only this gas-free linear example has an independent hand calculation. Substituting the Vogel result into its inflow equation checks consistency at the returned pressure and leaves the tubing pressure unverified by that check.

## Continual improvement

Compare the traverse with a published worked example when one is available.
