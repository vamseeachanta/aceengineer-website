# `energy_tech_screen`

`energy_tech_screen` screens what a megawatt-hour from one generation technology costs over the plant life. It uses the fixed-charge-rate form of the levelised cost with the charge rate written as the capital recovery factor of the caller's real cost of capital i and life n: CRF = i (1 + i)^n / ((1 + i)^n - 1), or 1/n at i = 0; annual energy E = 8760 CF / 1000 MWh per kW; LCOE = (CRF capex + fixed O&M) / E + variable O&M + fuel, in USD/MWh. Optional `capacity_factor_range` and `wacc_range` each add a low, reference and high row, and the band spans the reference and every row. It is a port of digitalmodel `economics.energy_tech_screen.energy_tech_screen`, part of digitalmodel issue 8068. No cost data is held: capital and operating costs, fuel cost, capacity factor, cost of capital and life are all inputs, and `cost_basis` reads "not established" unless the caller names the source. Not established: a cost or contingency adjustment for technology readiness (the level is echoed, not scored). Degradation, tax, depreciation, inflation, grid charges and end-of-life cost are outside the screen. The result is not a project cost estimate, a bid price or financial advice. The inputs below are a synthetic plant chosen for hand arithmetic.

Prompt:

> A synthetic onshore wind plant costs 1000 USD per kW, 20 USD per kW-yr fixed O&M and 2 USD/MWh variable O&M with a fuel cost of 0 USD/MWh, at a capacity factor of 0.4, a real WACC of 0.07 and a 30-year life. What is the levelised cost of energy?

Arguments:

```json
{
  "technology": "onshore wind (synthetic)",
  "capacity_factor": 0.4,
  "capex_usd_per_kw": 1000,
  "fixed_om_usd_per_kw_yr": 20,
  "variable_om_usd_per_mwh": 2,
  "fuel_usd_per_mwh": 0,
  "wacc": 0.07,
  "life_years": 30
}
```

Result:

```json
{
  "technology": "onshore wind (synthetic)",
  "capacity_factor": 0.4,
  "wacc": 0.07,
  "life_years": 30,
  "capital_recovery_factor": 0.08058640351111118,
  "annual_energy_mwh_per_kw": 3.504,
  "components_usd_per_mwh": {
    "capital": 22.998402828513466,
    "fixed_om": 5.707762557077626,
    "variable_om": 2,
    "fuel": 0
  },
  "lcoe_usd_per_mwh": 30.706165385591092,
  "sensitivity": {},
  "lcoe_band_usd_per_mwh": {
    "low": 30.706165385591092,
    "high": 30.706165385591092
  },
  "cost_basis": "not established",
  "trl": null,
  "trl_risk_note": "not established: no technology readiness level was given."
}
```

Warning: cost_basis not given: the cost source is not established; cite the cost source and its retrieval date

Warning: real, before tax, constant annual energy: degradation, tax, depreciation, inflation, grid charges and end-of-life cost are outside this screen

CRF = 0.07 x 1.07^30 / (1.07^30 - 1) = 0.0805864. The plant sends out 8760 x 0.40 / 1000 = 3.504 MWh per kW a year, so the capital part is 0.0805864 x 1000 / 3.504 = 22.998 USD/MWh, the fixed part 20 / 3.504 = 5.708 USD/MWh and the variable part 2.000 USD/MWh: 30.706 USD/MWh in all.
