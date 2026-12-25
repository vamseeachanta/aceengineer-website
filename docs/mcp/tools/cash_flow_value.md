# `cash_flow_value`

`cash_flow_value` returns the net present value, the internal rate of return and the payback period of equally spaced annual or monthly cash flows. The first flow is at time 0 and each later one at the end of its period; a monthly stream is discounted at (1 + r)^(1/12) - 1 a month. No rate of return is given when none exists or when there are several, and the payback reads not reached or not applicable where it applies. This is arithmetic on the numbers given, not investment advice. The inputs below are invented.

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
