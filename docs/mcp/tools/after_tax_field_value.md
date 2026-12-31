# `after_tax_field_value`

`after_tax_field_value` returns the after-tax cash flow of a field year by year, its net present value, its internal rate of return and its economic life, from production, price, costs and tax terms that the user enters. It is a port of `worldenergydata.economics.field_valuation`: one income tax, capex deducted in part at once and the rest straight-line, and every annual flow discounted from mid-year. Losses lower tax in the year they arise; there is no loss carry-forward, because the engine has none. Payback and break-even price are not given for the same reason. At a tax rate of zero the NPV equals `cash_flow_value` divided by (1 + r)^(`first_year_offset_years` + 0.5), because `cash_flow_value` takes the first flow at time 0. The two rates of return agree only when there is a single rate between 0 % and 500 % a year; where there are several, both tools give none, and where the only rate is below 0 % (for example net flows of -100 and 80, a rate of -20 %), `cash_flow_value` gives it and this tool does not. This is a screening estimate on the user's own numbers, not investment advice. The inputs below are invented.

Prompt:

> An invented field spends 150 in year 0, then produces 2, 1.5, 1 and 0.5 MMbbl at 70 USD/bbl, with opex of 20, 18, 16 and 14 and abandonment of 10 in the last year (all money in USD million). With 21 % income tax, a fraction of 0.85 of capex expensed at once and the rest amortised over 5 years, what are its after-tax NPV at 10 % a year, its rate of return and its economic life?

Arguments:

```json
{
  "production_mmbbl": [
    0,
    2,
    1.5,
    1,
    0.5
  ],
  "price_usd_per_bbl": [
    70,
    70,
    70,
    70,
    70
  ],
  "opex_usd_million": [
    0,
    20,
    18,
    16,
    14
  ],
  "capex_usd_million": [
    150,
    0,
    0,
    0,
    0
  ],
  "abandonment_usd_million": [
    0,
    0,
    0,
    0,
    10
  ],
  "tax_rate_percent": 21,
  "expensed_fraction": 0.85,
  "amortisation_years": 5,
  "discount_rate_percent": 10
}
```

Result:

```json
{
  "revenue_usd_million": [
    0,
    140,
    105,
    70,
    35
  ],
  "tax_deductions_usd_million": [
    132,
    4.500000000000001,
    4.500000000000001,
    4.500000000000001,
    4.500000000000001
  ],
  "tax_usd_million": [
    -27.72,
    24.255,
    17.325,
    10.395,
    1.3649999999999998
  ],
  "net_cash_flow_usd_million": [
    -122.28,
    95.745,
    69.675,
    43.605000000000004,
    9.635
  ],
  "total_tax_usd_million": 25.619999999999997,
  "total_net_cash_flow_usd_million": 96.38000000000001,
  "npv_usd_million": 58.81478818793923,
  "irr_percent": 40.04038605261441,
  "economic_life_years": 5
}
```

Warning: Losses lower tax in the year they arise (negative tax): this assumes other taxable income in the same country. Loss carry-forward is not offered, because the engine has none.
Warning: Payback and break-even price are not given: the engine has neither.
