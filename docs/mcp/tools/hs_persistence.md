# `hs_persistence`

`hs_persistence` gives the mean duration of a calm spell with significant wave height Hs below a working limit h_t, the mean storm duration and the distribution of calm durations, from a two-parameter Weibull of Hs, F(h) = 1 - exp(-(h/lam)^k), with no time series. The method is the Kuwashima and Hogben persistence model: P = F(h_t), C = Gamma(1 + 1/k)^k, A = 35/sqrt(C) hours, beta = 0.6 C^0.287, mean calm duration tau_l = P/(1 - P) A (-ln(1 - P))^(-beta), reported in days, and P(tau < x tau_l) = 1 - exp(-C_l x^alpha_l) with alpha_l = 0.267 k (h_t/h_bar)^(-0.4) and C_l = Gamma(1 + 1/alpha_l)^alpha_l. The mean storm duration comes from the identity tau_g = tau_l (1 - P)/P, which the source workbook does not show. It is a port of digitalmodel `weather_window.persistence.hs_persistence`, part of digitalmodel issue 7835. Not established: the constants 35, 0.6, 0.287, 0.267 and 0.4 and the report number of Kuwashima and Hogben (1986) have not been checked against the paper. Inputs where P rounds to 0 or 1 are refused, as the model is singular there. The result is a screening estimate, not an operability acceptance. The inputs below are golden case 1 of the issue.

Prompt:

> Monthly significant wave height follows a two-parameter Weibull with shape 1.8 and scale 2.0 m. How long does a calm spell below Hs 2.5 m last on average, and how likely is a calm spell shorter than its mean?

Arguments:

```json
{
  "k": 1.8,
  "lam_m": 2.0,
  "h_t_m": 2.5
}
```

Result:

```json
{
  "P_below": 0.7755945415356361,
  "tau_calm_mean_days": 4.464917379102205,
  "tau_storm_mean_days": 1.291850029629044,
  "x": [0.5, 1, 1.5],
  "calm_duration_cdf": [0.690866295961883, 0.7919667652358786, 0.8444984313658904]
}
```

Hs is below 2.5 m with probability 0.776. The mean calm spell lasts 4.465 days and the mean storm 1.292 days. A calm spell is shorter than its mean with probability 0.792 and shorter than half its mean with probability 0.691. These values equal the issue 7835 golden case 1 (P = 0.77559454, tau_l = 4.46491738 days, CDF 0.6908663, 0.79196677 and 0.84449843) to 1e-6 relative; that table comes from the workbook formulas and checks the port, not the Kuwashima and Hogben constants.
