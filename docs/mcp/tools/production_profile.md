# `production_profile`

`production_profile` returns the yearly oil volumes of one field profile: a linear build-up to the plateau rate, the plateau, then an Arps decline (exponential, hyperbolic or harmonic) to an economic limit. It gives the total of the years asked for, its share of the stated recoverable volume and the EUR, and refuses a profile that produces more than the recoverable volume. The decline is the nominal Di per year that `decline_and_eur` returns, not an effective decline. With a netback per barrel and an initial investment it also returns `cash_flow_value_arguments`, the annual cash flows that `cash_flow_value` takes once a discount rate is added. A year is 365.25 days from first oil. It is a screening profile, not a reserves estimate. The inputs below are invented.

Prompt:

> An invented oil field builds up linearly over 1 year to 10,000 bbl/day and holds that plateau for 2 years. It then declines exponentially (b exponent 0) at a nominal 0.6931471805599453 per year, so the rate halves each year, with no economic limit (0 bbl/day). The recoverable volume is 15,000,000 barrels. Give the oil produced in each of the first 6 years, the total and its share of the recoverable volume, and the cash flows for a netback of 30 per barrel after an investment of 250,000,000 now.

Arguments:

```json
{
  "ramp_years": 1,
  "plateau_years": 2,
  "plateau_rate_bopd": 10000,
  "nominal_decline_di_per_year": 0.6931471805599453,
  "b_exponent": 0,
  "economic_limit_bopd": 0,
  "years": 6,
  "recoverable_bbl": 15000000,
  "netback_per_bbl": 30,
  "investment": 250000000
}
```

Result:

```json
{
  "yearly": [
    {
      "year": 1,
      "oil_bbl": 1826250,
      "average_rate_bopd": 5000,
      "cumulative_oil_bbl": 1826250
    },
    {
      "year": 2,
      "oil_bbl": 3652500,
      "average_rate_bopd": 10000,
      "cumulative_oil_bbl": 5478750
    },
    {
      "year": 3,
      "oil_bbl": 3652500,
      "average_rate_bopd": 10000,
      "cumulative_oil_bbl": 9131250
    },
    {
      "year": 4,
      "oil_bbl": 2634721.8184234686,
      "average_rate_bopd": 7213.475204444815,
      "cumulative_oil_bbl": 11765971.818423469
    },
    {
      "year": 5,
      "oil_bbl": 1317360.9092117362,
      "average_rate_bopd": 3606.7376022224125,
      "cumulative_oil_bbl": 13083332.727635205
    },
    {
      "year": 6,
      "oil_bbl": 658680.4546058662,
      "average_rate_bopd": 1803.3688011112013,
      "cumulative_oil_bbl": 13742013.182241071
    }
  ],
  "yearly_oil_bbl": [
    1826250,
    3652500,
    3652500,
    2634721.8184234686,
    1317360.9092117362,
    658680.4546058662
  ],
  "total_oil_bbl": 13742013.182241071,
  "recoverable_bbl": 15000000,
  "share_of_recoverable": 0.9161342121494047,
  "eur_bbl": 14400693.63684694,
  "remaining_after_last_year_bbl": 658680.4546058681,
  "cash_flow_value_arguments": {
    "cash_flows": [
      -250000000,
      54787500,
      109575000,
      109575000,
      79041654.55270407,
      39520827.276352085,
      19760413.638175987
    ],
    "period": "annual"
  }
}
```

To value the profile, pass `cash_flow_value_arguments` to `cash_flow_value` with a `discount_rate_percent`; no number is retyped.
