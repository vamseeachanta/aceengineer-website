# `after_tax_field_value`

The tool estimates annual after-tax cash flow, net present value (NPV), internal rate of return (IRR) and economic life from the field data you supply. It reports an IRR only when it can establish one distinct rate from 0 % to 500 % a year, including both endpoints. This calculation is for screening only and gives no investment advice.

Supply one finite, nonnegative value per year for production, price, operating cost, investment and abandonment. All five series must cover the same 1 to 100 years. Tax and discount rates range from 0 % to 100 %, the expensed fraction from 0 to 1, and amortisation from 1 to 100 whole years. The first year can start 0 to 100 years after valuation. The offset defaults to zero.

The tool follows `worldenergydata.economics.field_valuation` for one income tax, immediate expensing of part of each investment, straight-line amortisation of the rest and mid-year discounting. Losses lower tax immediately. The engine has no loss carry-forward, payback or break-even price calculation.

The engine can select one of several rates. This tool uses Descartes’ rule of signs and bisection on the polynomial formed from the reported net flows. A rate where NPV touches zero without changing sign counts once. If several rates exist or the calculation cannot distinguish a stationary zero from nearby roots, it returns `null` and explains why in the warnings.

## Comparison at zero tax

For the same annual flows and annual discount rate `r` expressed as a fraction, divide the NPV from `cash_flow_value` by `(1 + r)^(first_year_offset_years + 0.5)`. That tool takes the first flow at time zero.

To report the same IRR, `cash_flow_value` must find only one nonnegative rate across its full search range, and this tool must establish that rate as unique between 0 % and 500 %. For flows `[-10, 82, -84]`, this tool reports 20 %. `cash_flow_value` also finds 600 %, above this tool’s limit, and therefore withholds the IRR. For `[-100, 80]`, only `cash_flow_value` reports the sole rate of −20 %.

## Worked example

The inputs are invented.

> An invented field spends 150 in year 0, then produces 2, 1.5, 1 and 0.5 MMbbl at 70 USD/bbl, with opex of 20, 18, 16 and 14 and abandonment of 10 in the last year (all money in USD million). With 21 % income tax, a fraction of 0.85 of capex expensed at once and the rest amortised over 5 years, what are its after-tax NPV at 10 % a year, its rate of return and its economic life?

### Arguments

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

### Result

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

## Continual improvement

Add an independently published field example when one with matching tax and timing assumptions becomes available.
