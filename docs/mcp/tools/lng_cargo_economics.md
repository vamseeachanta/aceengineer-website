# `lng_cargo_economics`

`lng_cargo_economics` screens an LNG export plant after liquefaction: annual output, operating cost per MMBtu with gas excluded (fuel and shrink, O&M), cargo energy and FOB value, shipping and delivered-ex-ship cost and margin for one route, simple and discounted payback on the fixed fee within the contract term, and the break-even fixed fee. It is a port of digitalmodel `economics.lng_export_economics.run_inputs`. Every price, cost, rate, ship and route figure is an input; no default data is built in. One route and one fixed fee are taken per call, and grid-driven plants are not offered. Shipping charges the charter for the round trip (laden and ballast legs); boil-off on the ballast leg, heel and the ship's fuel are not modelled. Tax and construction time are not covered. Not advice to invest.

Prompt:

> Using the AceEngineer LNG cargo economics tool: a plant of 10 mtpa at utilisation 1, 50 MMBtu/t, capex 12000000000 USD, fuel share 0.2, O&M 0.6 USD/MMBtu, contracted share 0.9 over 20 years at a discount rate of 0.08; Henry Hub 4 USD/MMBtu, slope 1.15, fixed fee 3.5 USD/MMBtu; a ship of 100000 cubic metres, fill 1, 500 kg per cubic metre, 60000 USD/d, boil-off 0.001 per day; a voyage of 20 days one way, port and canal 300000 USD, DES price 10 USD/MMBtu. What are the landed cost, margin and payback?

Arguments:

```json
{
  "capacity_mtpa": 10,
  "utilisation": 1,
  "mmbtu_per_t": 50,
  "capex_usd": 12000000000,
  "fuel_share": 0.2,
  "om_usd_per_mmbtu": 0.6,
  "contracted_share": 0.9,
  "term_years": 20,
  "discount_rate": 0.08,
  "hh_usd_per_mmbtu": 4,
  "hh_slope": 1.15,
  "fee_usd_per_mmbtu": 3.5,
  "cargo_m3": 100000,
  "fill": 1,
  "density_kg_m3": 500,
  "charter_usd_per_d": 60000,
  "boil_off_per_d": 0.001,
  "one_way_days": 20,
  "port_canal_usd": 300000,
  "des_price_usd_per_mmbtu": 10
}
```

Result:

```json
{
  "annual_mmbtu": 500000000,
  "cargo_loaded_mmbtu": 2500000,
  "cargoes_per_year": 200,
  "operating_cost": {
    "fuel_usd_per_mmbtu": 1,
    "fixed_usd_per_mmbtu": 0.6,
    "power_usd_per_mmbtu": 0,
    "total_usd_per_mmbtu": 1.6,
    "fixed_usd_per_year": 300000000,
    "fuel_share_of_feed": 0.2
  },
  "contracted_mmbtu_per_year": 450000000,
  "sales": {
    "fob_usd_per_mmbtu": 8.1,
    "annual_sales_usd": 4050000000,
    "capex_over_annual_sales_years": 2.962962962962963,
    "cargo_fob_value_usd": 20250000
  },
  "breakeven": {
    "contract_years": 20,
    "discount_rate": 0.08,
    "simple_fee_usd_per_mmbtu": 2,
    "discounted_fee_usd_per_mmbtu": 3.38272556861735
  },
  "route": {
    "route": "route",
    "loaded_mmbtu": 2500000,
    "delivered_mmbtu": 2450472.1620738367,
    "fob_usd_per_mmbtu": 8.1,
    "shipping_usd_per_mmbtu": 1.2655420188807185,
    "delivered_cost_usd_per_mmbtu": 9.365542018880719,
    "destination_price_usd_per_mmbtu": 10,
    "margin_usd_per_mmbtu": 0.6344579811192812,
    "fob_value_usd": 20250000,
    "destination_value_usd": 24504721.620738365
  },
  "payback": {
    "fee_usd_per_mmbtu": 3.5,
    "capex_usd": 12000000000,
    "contracted_mmbtu_per_year": 450000000,
    "fee_revenue_usd_per_year": 1575000000,
    "fixed_opex_usd_per_year": 300000000,
    "annual_cash_usd": 1275000000,
    "simple_years": 9.411764705882353,
    "discounted_years": 18.172099670365554,
    "discount_rate": 0.08,
    "cumulative_cash_usd_bn": [
      -12,
      -10.725,
      -9.45,
      -8.175,
      -6.9,
      -5.625,
      -4.35,
      -3.075,
      -1.8,
      -0.525,
      0.75,
      2.025,
      3.3,
      4.575,
      5.85,
      7.125,
      8.4,
      9.675,
      10.95,
      12.225,
      13.5
    ]
  }
}
```
