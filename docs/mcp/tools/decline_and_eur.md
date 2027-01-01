# `decline_and_eur`

Zero-rate months count toward elapsed time but are omitted from the fit. The
initial rate refers to the start of `first_month`, even if the well was shut in.
The tool refuses a harmonic fit if the reciprocal rate at that date is zero,
negative or indistinguishable from zero after allowing for rounding in the
slope and intercept. It also refuses either model if the fit shows no
resolvable decline.

The forecast stops before counting a month whose rate is at or below the
economic limit. Rates up to four floating-point steps above the limit count
as equal to it.

Prompt:

> Fit an exponential decline to the monthly average oil rates (bbl/day) listed below, starting in January 2020. Estimate the EUR to an economic limit of 50 bbl/day with a forecast cap of 600 months.

Arguments:

```json
{
  "first_month": "2020-01",
  "monthly_oil_rate_bopd": [1000, 970, 940.9, 912.673, 885.2928099999999, 858.7340256999998, 832.9720049289998, 807.9828447811298, 783.7433594376959, 760.2310586545651, 737.4241268949281, 715.3014030880802, 693.8423609954377, 673.0270901655746, 652.8362774606073, 633.2511891367891, 614.2536534626854, 595.8260438588048, 577.9512625430408, 560.6127246667495, 543.794342926747, 527.4805126389446, 511.65609725977623, 496.3064143419829],
  "model": "exponential",
  "economic_limit_bopd": 50,
  "max_forecast_months": 600
}
```

Result:

```json
{
  "model": "exponential",
  "initial_rate_qi_bopd": 999.8937358137962,
  "nominal_decline_di_per_year": 0.3655192529141515,
  "b_exponent": 0,
  "r_squared": 0.9999917346177362,
  "r_squared_basis": "on the rates (bbl/day) of the months used in the fit, against the fitted Arps rates",
  "eur_bbl": 964970.5120089991,
  "produced_in_history_bbl": 526332.6872355072,
  "remaining_bbl": 438637.82477349194,
  "economic_limit_reached": true,
  "months_to_economic_limit": 75,
  "forecast": [{"forecast_month": 12, "oil_rate_bopd": 344.3130209166117, "cumulative_forecast_oil_bbl": 149519.91894154914}, {"forecast_month": 24, "oil_rate_bopd": 238.89686586851715, "cumulative_forecast_oil_bbl": 253262.26340752194}, {"forecast_month": 36, "oil_rate_bopd": 165.75531291226514, "cumulative_forecast_oil_bbl": 325242.4658546881}, {"forecast_month": 48, "oil_rate_bopd": 115.0070498361598, "cumulative_forecast_oil_bbl": 375184.94181284803}, {"forecast_month": 60, "oil_rate_bopd": 79.79606372567883, "cumulative_forecast_oil_bbl": 409836.84358628624}, {"forecast_month": 72, "oil_rate_bopd": 55.36540407899932, "cumulative_forecast_oil_bbl": 433879.5902358908}, {"forecast_month": 75, "oil_rate_bopd": 50.530398736166696, "cumulative_forecast_oil_bbl": 438637.82477349194}]
}
```
