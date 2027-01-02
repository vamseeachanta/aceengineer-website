# `carbon_breakeven_price`

`carbon_breakeven_price` returns the net present value of a field's yearly cash flows at each carbon price the user lists, and the carbon price at which the NPV is zero. The carbon cost of each year is its emissions times one flat carbon price, taken from the cash flow before carbon; the first flow is at time 0 and each later one at the end of its year. It is a port of `worldenergydata.economics.carbon` (`carbon_npv_curve`, `breakeven_carbon_price`). The break-even is searched between 0 and an upper limit (2000 per tonne unless the user gives another), and none is given when the NPV is below zero with no carbon price or stays above zero up to the limit. With no emissions the NPV does not depend on the carbon price: none is given unless the NPV is zero, when every price breaks even and 0 is given. An NPV within 1e-12 of sum (|CF[t]| + E[t] p) / (1 + r)^t, the summed sizes of its discounted flows and carbon costs, is floating-point rounding and is given as 0. So a field that returns exactly the discount rate (for example -100 now and 110 a year later at 10 %) breaks even at a carbon price of 0, and one whose flows cancel in every year at the search limit (2.1 a year, 3 t a year, limit 0.7) breaks even at the limit; the worldenergydata engine compares the raw sum and can give no break-even there. This is arithmetic on the user's numbers, not investment advice. The inputs below are invented.

Prompt:

> An invented field costs one million now, then earns 400000 at the end of each of the next four years before any carbon cost, and emits 2000 tonnes of carbon dioxide in each of those years. What is its net present value at 10 % a year with carbon prices of 0, 25, 50 and 100 per tonne, and at what carbon price is the value zero?

Arguments:

```json
{
  "net_cash_flows": [
    -1000000,
    400000,
    400000,
    400000,
    400000
  ],
  "emissions_tco2": [
    0,
    2000,
    2000,
    2000,
    2000
  ],
  "discount_rate_percent": 10,
  "carbon_prices": [
    0,
    25,
    50,
    100
  ]
}
```

Result:

```json
{
  "npv_at_zero_carbon_price": 267946.17853971693,
  "npv_by_carbon_price": [
    {
      "carbon_price": 0,
      "npv": 267946.17853971693
    },
    {
      "carbon_price": 25,
      "npv": 109452.90622225235
    },
    {
      "carbon_price": 50,
      "npv": -49040.36609521226
    },
    {
      "carbon_price": 100,
      "npv": -366026.9107301415
    }
  ],
  "breakeven_carbon_price": 42.264598146951045,
  "breakeven_note": "the NPV is zero at a carbon price of 42.2646 per t CO2",
  "search_upper_carbon_price": 2000
}
```
