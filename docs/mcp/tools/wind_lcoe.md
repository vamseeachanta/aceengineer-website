# `wind_lcoe`

`wind_lcoe` returns the levelised cost of wind energy in USD/MWh by the fixed charge rate method (NREL Cost of Wind Energy Review, 2024 edition). Supply `capex_usd_per_kw`, `opex_usd_per_kw_yr`, `net_energy_mwh_per_mw_yr` and `fixed_charge_rate_percent`. No default price is built in. Subsidies, curtailment and the sale price are not covered.

Prompt:

> What is the levelised cost of energy of a wind project with a capital cost of 5411 USD/kW, an operating cost of 135 USD/kW per year, net energy of 4295 MWh/MW per year and a real fixed charge rate of 6.76 percent?

Arguments:

```json
{
  "capex_usd_per_kw": 5411,
  "opex_usd_per_kw_yr": 135,
  "net_energy_mwh_per_mw_yr": 4295,
  "fixed_charge_rate_percent": 6.76
}
```

Result:

```json
{
  "lcoe_usd_per_mwh": 116.59688009313155,
  "capital_part_usd_per_mwh": 85.16498253783469,
  "operating_part_usd_per_mwh": 31.431897555296857,
  "net_capacity_factor_percent": 49.0296803652968
}
```
