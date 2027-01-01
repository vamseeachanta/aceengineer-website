# `metocean_weibull_hs`

`metocean_weibull_hs` fits a Weibull distribution, F(h) = 1 − exp(−((h − c)/λ)^k), to significant wave height samples by maximum likelihood and returns Hs at given probabilities of exceedance per sample, Hs(p) = c + λ (−ln p)^(1/k).

Supply at least 30 finite heights in `hs_m`, each greater than 0 m and at most 100 m. With `n_params` set to 2, the location c is fixed at 0 m and the limit is 200,000 samples. With 3, the tool fits c below the smallest sample and accepts up to 20,000 samples. The optional `exceedance_probabilities` list takes up to 100 probabilities strictly between 0 and 1.

The tool refuses constant samples and shape roots above the search cap of 1,048,576. A three-parameter fit requires a shape above 1. If the best grid point is an endpoint, the profile slope must point into the grid. The tool refuses the fit if that slope is zero or not finite.

The engine is `worldenergydata.metocean.ndbc_analysis.fit_weibull_hs` (scipy.stats.weibull_min.fit). The tool solves the likelihood equations to double precision. On the golden cases, SciPy's search stops within about 3e-5 relative of the same maximum, so the parity tolerance against the engine is 1e-4 relative. The fit assumes independent samples, although hourly or 3-hourly records are correlated. For return values use `extreme_wave_height` on yearly maxima. A probability below 1/n is an extrapolation of the fitted tail and gives a warning.

Prompt:

> Fit a Weibull distribution with 2 parameters to these Hs samples in metres: 0.926, 1.882, 0.229, 0.757, 2.771, 2.25, 1.234, 3.233, 1.519, 1.877, 1.301, 2.469, 1.544, 6.609, 1.563, 0.219, 1.61, 1.666, 0.952, 1.076, 0.995, 2.47, 0.437, 2.242, 2.094, 1.753, 1.138, 0.366, 2.034, 1.581. Give Hs at exceedance probabilities 0.5, 0.1 and 0.01.

Arguments:

```json
{
  "hs_m": [
    0.926,
    1.882,
    0.229,
    0.757,
    2.771,
    2.25,
    1.234,
    3.233,
    1.519,
    1.877,
    1.301,
    2.469,
    1.544,
    6.609,
    1.563,
    0.219,
    1.61,
    1.666,
    0.952,
    1.076,
    0.995,
    2.47,
    0.437,
    2.242,
    2.094,
    1.753,
    1.138,
    0.366,
    2.034,
    1.581
  ],
  "n_params": 2,
  "exceedance_probabilities": [
    0.5,
    0.1,
    0.01
  ]
}
```

Result:

```json
{
  "n_samples": 30,
  "n_params": 2,
  "weibull_shape": 1.5602416555727572,
  "scale_m": 1.890426911124971,
  "location_m": 0,
  "log_likelihood": -41.43956785301174,
  "hs_at_exceedance": [
    {
      "probability": 0.5,
      "hs_m": 1.4946542236550309
    },
    {
      "probability": 0.1,
      "hs_m": 3.2263648145495583
    },
    {
      "probability": 0.01,
      "hs_m": 5.030967724592321
    }
  ]
}
```

Warning: Probabilities below 1/n = 0.0333 (0.01) lie beyond the samples: their Hs is an extrapolation of the fitted tail.

Check: the shape solves sum(h^k ln h)/sum(h^k) − 1/k = mean(ln h), and `scripts/mcp/build_metocean_weibull_hs_golden.py` solves it independently with scipy.optimize.brentq (k = 1.560242, λ = 1.890427 m). Hs at p = 0.5 is λ (ln 2)^(1/k) = 1.4947 m. The 1 % value lies beyond 1/30 of the samples and carries the extrapolation warning.

## Continual improvement

Check the stability of three-parameter fits when the smallest and largest heights are adjacent floating-point values.
