# `cash_flow_value`

`cash_flow_value` calculates net present value, internal rate of return and payback for equally spaced annual or monthly cash flows. The first flow occurs at time 0 and each later flow at the end of its period. For an annual discount rate r expressed as a fraction, the monthly rate is (1 + r)^(1/12) − 1.

The tool lists each distinct rate it finds in `rates_per_period`, counting a repeated root once. A rate at which the net present value only touches zero is listed only when it is an exact repeated root of the cash-flow polynomial, confirmed with integer arithmetic. It selects a rate only if it is unique or is the sole nonnegative rate. If it finds two positive rates, both `irr_per_period` and `irr_annual` are `null`. The scan can miss closely spaced rates.

Payback is the first period when the undiscounted balance recovers from a deficit. The calculation allows for rounding in the supplied amounts. The example uses invented inputs and gives no investment advice.

Prompt:

> An invented project costs one thousand now and then returns 300, 400, 500 and 200 at the end of each of the next four years. What are its net present value at 10 % a year, its internal rate of return and its payback?

Arguments:

```json
{
  "cash_flows": [
    -1000,
    300,
    400,
    500,
    200
  ],
  "discount_rate_percent": 10,
  "period": "annual"
}
```

Result:

```json
{
  "npv": 115.56587664776978,
  "discount_rate_per_period": 0.1,
  "period": "annual",
  "irr_per_period": 0.15322137877181552,
  "irr_annual": 0.15322137877181552,
  "irr_note": null,
  "rates_per_period": [
    0.15322137877181552
  ],
  "payback_status": "reached",
  "payback_periods": 3,
  "payback_years": 3,
  "payback_falls_below_zero_again_at": null,
  "payback_note": "payback at period 3 (3 years)"
}
```

## Continual improvement

Count the roots in each scan interval exactly (Sturm), so that two zeros of the fourth derivative in one interval are also separated.
