# `after_tax_field_value`

The tool estimates annual after-tax cash flow, net present value (NPV), internal rate of return (IRR), undiscounted payback and economic life from the field data you supply. It reports an IRR only when it can establish one distinct rate from 0 % to 500 % a year, including both endpoints. This calculation is for screening only and gives no investment advice.

Supply one finite, nonnegative value per year for production, price, operating cost, investment and abandonment. All five series must cover the same 1 to 100 years. Tax and discount rates range from 0 % to 100 %, the expensed fraction from 0 to 1, and amortisation from 1 to 100 whole years. The first year can start 0 to 100 years after valuation. The offset defaults to zero.

The tool follows `worldenergydata.economics.field_valuation` for one income tax, immediate expensing of part of each investment, straight-line amortisation of the rest and mid-year discounting. Losses lower tax immediately. The engine has no loss carry-forward or break-even price calculation.

Payback follows `field_valuation.payback_years`: the undiscounted years from the start of year 0 to the first recovery of the cumulative net cash flow, with each year's flow spread evenly over that year. It is 0 when the cumulative is never negative and `null` when the spend is not recovered by the last year. It is the first recovery only; a warning names the year when late spend, such as abandonment, turns the cumulative negative again.

The engine can select one of several rates. This tool takes the decimal representation of each parsed number and keeps revenue, deductions, tax and net flows in exact common units. It uses those flows for the IRR polynomial before rounding them for display and mid-year discounting. Digits lost when the server parses a number cannot be recovered.

Descartes’ rule of signs and bisection isolate distinct rates. A rate where NPV touches zero without changing sign counts once. If several rates exist or the calculation cannot distinguish a stationary zero from nearby roots, it returns `null` and explains why in the warnings.

For example, 0.68 MMbbl at 75 USD/bbl less 9 million USD of operating cost gives exactly 42 million USD. With flows `[-9, 42, -64, 32]` and `y = 1 + r`, the polynomial is `-(3y - 4)²(y - 2)`. It touches zero at 33⅓ % and crosses zero at 100 %. Expensing all investment immediately at 21 % tax multiplies each flow by 0.79 and leaves both rates unchanged. The tool withholds the IRR in both cases.

## Comparison at zero tax

For the same annual flows and annual discount rate `r` expressed as a fraction, divide the NPV from `cash_flow_value` by `(1 + r)^(first_year_offset_years + 0.5)`. That tool takes the first flow at time zero.

To report the same IRR, `cash_flow_value` must find only one nonnegative rate across its full search range, and this tool must establish that rate as unique between 0 % and 500 %. For flows `[-10, 82, -84]`, this tool reports 20 %. `cash_flow_value` also finds 600 %, above this tool’s limit, and therefore withholds the IRR. For `[-100, 80]`, only `cash_flow_value` reports the sole rate of −20 %.

## Worked example

The inputs are invented.

> An invented field spends 150 in year 0, then produces 2, 1.5, 1 and 0.5 MMbbl at 70 USD/bbl, with opex of 20, 18, 16 and 14 and abandonment of 10 in the last year (all money in USD million). With 21 % income tax, a fraction of 0.85 of capex expensed at once and the rest amortised over 5 years, what are its after-tax NPV at 10 % a year, its rate of return, its payback and its economic life?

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
    4.5,
    4.5,
    4.5,
    4.5
  ],
  "tax_usd_million": [
    -27.72,
    24.255,
    17.325,
    10.395,
    1.365
  ],
  "net_cash_flow_usd_million": [
    -122.28,
    95.745,
    69.675,
    43.605,
    9.635
  ],
  "total_tax_usd_million": 25.62,
  "total_net_cash_flow_usd_million": 96.38,
  "npv_usd_million": 58.81478818793923,
  "irr_percent": 40.0403860526144,
  "economic_life_years": 5,
  "payback_years": 2.3808396124865445
}
```

Payback: the cumulative net cash flow is −122.28, −26.535 and 43.14 at the ends of years 0 to 2, so payback = 2 + 26.535 / 69.675 = 2.381 years.

Warning: Losses lower tax in the year they arise (negative tax): this assumes other taxable income in the same country. Loss carry-forward is not offered, because the engine has none.
Warning: Break-even price is not given: the engine has none.

## Continual improvement

Add an independently published field example when one with matching tax and timing assumptions becomes available.
