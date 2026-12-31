# `nodal_analysis`

`nodal_analysis` finds the operating point of an oil well: the rate and flowing bottom-hole pressure where the inflow curve (IPR) meets the outflow curve (VLP) of the tubing. The inflow is a linear productivity index, Vogel (1968) with qmax given, or Fetkovich (1973). The outflow is digitalmodel's simplified homogeneous traverse: one average-pressure step with in-situ gas volume (z = 0.85), liquid holdup max(lambda, lambda^0.85), viscosity 2 cP and the Churchill (1977) friction factor. It is not Hagedorn-Brown, Beggs-Brill or any published multiphase correlation, and the tool says so in every answer. The rate band comes from a fixed class for the test quality score (Green +/-5 %, Amber +/-15 %, Red +/-30 %). The root is found with a line-for-line port of SciPy's brentq. It is a port of digitalmodel `production_engineering` (`nodal_solver.NodalSolver.solve`, `ipr_models` and `vlp_correlations.simplified_homogeneous_pwf`). The composite linear-plus-Vogel IPR and the Vogel test-point calibration are not offered. The inputs below are a hand check: gas-free oil, so the tubing holds a liquid column.

Prompt:

> An oil well has a reservoir pressure of 4000 psi and a linear productivity index of 1 bbl/d/psi. It produces gas-free 35 degAPI oil (GOR 0 scf/STB, water cut 0, gas gravity 0.65) up 8000 ft of 2.441 in tubing with roughness 0.0006 in and a mean temperature of 150 degF, against 200 psia at the wellhead. What are the operating rate and the flowing bottom-hole pressure?

Arguments:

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

Result:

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

The well flows 835.546 bbl/d at a flowing bottom-hole pressure of 3164.454 psi. By hand, the oil weighs 141.5/166.5 x 62.4 = 53.031 lb/ft3, the static column gives 200 + 53.031 x 8000/144 = 3146.146 psi, and the inflow gives q = 4000 - Pwf; friction takes 18.3 psi at this rate. The rate band is +/-15 % (Amber: no test quality score given).
