# `ppa_vs_grid_cost_screen`

`ppa_vs_grid_cost_screen` compares a power purchase agreement with grid supply. It levelises a contract price escalating each year with equal energy in every contract year, P_t = P_1 (1 + g)^(t - 1) and L = sum(P_t / (1 + r)^t) / sum(1 / (1 + r)^t) for t = 1 to N with end-of-year discounting at the caller's real rate r, and levelises an optional grid price over the same term to give the premium over grid. Over the caller's hourly load and carbon-free supply shapes it gives the hourly carbon-free match, 100 sum(min(load, supply)) / sum(load), and with an emission factor the avoided t CO2e (matched MWh times the factor). It is a port of digitalmodel `economics.ppa_vs_grid_screen.ppa_vs_grid_cost_screen`, part of digitalmodel issue 8068. No price or emission data is held: `price_basis` and `emission_basis` read "not established" unless the caller names the source. Not established: the basis-risk band, which needs hourly node and hub price series for the settlement points. The result is not a contract valuation, a bid price or financial advice. The inputs below are synthetic and chosen for hand arithmetic.

Prompt:

> A 3-year PPA starts at 50 USD/MWh and escalates 2 % a year, against a grid price of 55 USD/MWh, at a real discount rate of 0.07. Over four hours of 10 MWh load the carbon-free supply is 0, 5, 10 and 20 MWh, with an emission factor of 0.4 t CO2e/MWh. What is the levelised contract price, its premium over grid and the hourly match?

Arguments:

```json
{
  "contract_price_per_mwh": 50,
  "term_years": 3,
  "escalation_pct": 2,
  "load_shape_mwh": [
    10,
    10,
    10,
    10
  ],
  "region": "synthetic region",
  "carbon_free_shape_mwh": [
    0,
    5,
    10,
    20
  ],
  "discount_rate": 0.07,
  "grid_price_per_mwh": 55,
  "emission_factor_t_per_mwh": 0.4
}
```

Result:

```json
{
  "region": "synthetic region",
  "levelised_contract_usd_per_mwh": 50.961149646956365,
  "levelised_grid_usd_per_mwh": 55.00000000000001,
  "premium_over_grid_usd_per_mwh": -4.038850353043642,
  "load_mwh": 40,
  "matched_mwh": 25,
  "match_pct": 62.5,
  "avoided_tco2e": 10,
  "basis_risk_band": "not established: a basis-risk band needs hourly node and hub price series for the contract's settlement points, which this screen does not read.",
  "price_basis": "not established",
  "emission_basis": "not established"
}
```

Warning: price_basis not given: the price source is not established; cite it with its retrieval date

Warning: emission_basis not given: the emission factor source is not established; cite it with its retrieval date

Warning: basis-risk band not established: it needs hourly node and hub price series for the settlement points

The contract prices are 50, 51 and 52.02 USD/MWh and the discount factors 1/1.07 = 0.934579, 0.873439 and 0.816298, so the levelised contract price is 133.7382 / 2.624316 = 50.961 USD/MWh, 4.039 USD/MWh below the flat 55 USD/MWh grid price. In the four hours the carbon-free supply covers 0, 5, 10 and 10 MWh of the 10 MWh load: 25 of 40 MWh, a 62.5 % hourly match, and 25 x 0.4 = 10 t CO2e avoided.
