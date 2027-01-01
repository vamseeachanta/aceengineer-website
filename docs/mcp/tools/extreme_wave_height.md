# `extreme_wave_height`

`extreme_wave_height` fits a generalised extreme value (GEV) distribution by maximum likelihood to at least 10 yearly maxima of significant wave height, `annual_maxima_m`, and gives the return level for each of `return_periods_years`. The level for T years is the annual quantile with exceedance probability 1/T (Gilleland and Katz 2016, Equations (2) to (4)). It ports `digitalmodel.hydrodynamics.extreme_value.fit_gev` and `gev_return_level`, which use `scipy.stats.genextreme.fit`.

- The screen always reports SciPy's fit, as digitalmodel does. It also runs a second search from Gumbel moment estimates. If that search ends at a shape ξ above −1 with a likelihood higher by more than the search tolerance, the result warns that the fit may be a local optimum or that the likelihood may have a near-singular spike at the smallest maxima. The second search never replaces the fit.
- It refuses an unconverged initial fit, a scale at floating-point resolution, observations outside the fitted support or a nonpositive return height.
- There is no confidence interval: digitalmodel gives the fitted level only, and the result says so.
- A return period more than three times the record length is flagged as an extrapolation of the fitted tail.
- Fewer than 15 years and a fitted shape below -0.5 also give a warning.

Prompt:

> Fifteen yearly maxima of significant wave height are 6.2, 7.1, 5.8, 8.4, 6.9, 7.7, 6.5, 9.3, 7.0, 6.1, 8.0, 7.4, 6.8, 10.2 and 7.2 m, all invented. What are the 10, 50 and 100 year wave heights?

Arguments:

```json
{
  "annual_maxima_m": [
    6.2,
    7.1,
    5.8,
    8.4,
    6.9,
    7.7,
    6.5,
    9.3,
    7,
    6.1,
    8,
    7.4,
    6.8,
    10.2,
    7.2
  ],
  "return_periods_years": [
    10,
    50,
    100
  ]
}
```

Result:

```json
{
  "gev_location_m": 6.810947033429178,
  "gev_scale_m": 0.8415274324162869,
  "gev_shape_xi": 0.0854273025943008,
  "years_of_record": 15,
  "ks_statistic": 0.09642467897842427,
  "return_levels": [
    {
      "return_period_years": 10,
      "hs_m": 8.898969879949075
    },
    {
      "return_period_years": 50,
      "hs_m": 10.708029619289281
    },
    {
      "return_period_years": 100,
      "hs_m": 11.552988120045427
    }
  ],
  "confidence_interval": null
}
```

Warning: No confidence interval: digitalmodel gev_return_level gives the fitted level only. Treat each level as a point estimate.
Warning: Return period 50, 100 years is more than three times the 15-year record: the level is an extrapolation of the fitted tail.
