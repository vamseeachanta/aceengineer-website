# `hs_persistence`

The tool estimates mean calm and storm durations and the distribution of calm durations from a two-parameter Weibull fit to significant wave height Hs. It uses the **assumed workbook variant** of the Kuwashima and Hogben model, ported from digitalmodel `weather_window.persistence.hs_persistence`. This screen uses no time series and cannot establish operability.

For a working limit h_t, let z = (h_t/lam)^k. The probability below the limit is P = 1 - exp(-z). The tool computes the storm probability Q = exp(-z) directly to retain precision near P = 1. It refuses inputs where P rounds to 0 or 1.

The workbook uses C = Gamma(1 + 1/k)^k, A = 35/sqrt(C) hours and beta = 0.6 C^0.287. Mean calm duration is tau_l = (P/Q) A z^(-beta)/24 days. The identity tau_g = tau_l Q/P gives the mean storm duration. The calm duration distribution is P(tau < x tau_l) = 1 - exp(-C_l x^alpha_l), with h_bar = lam Gamma(1 + 1/k), alpha_l = 0.267 k (h_t/h_bar)^(-0.4) and C_l = Gamma(1 + 1/alpha_l)^alpha_l.

[EquiMar Appendix B.1–B.2, equations 4–11](https://pure.manchester.ac.uk/ws/portalfiles/portal/36945842/FULL_TEXT.PDF#page=24) restate the method. For zero location, Appendix B.1 (equations 5 and 6) uses A = 35/sqrt(k) hours and beta = 0.6 k^0.287. For the inputs below this gives **2.824401 days** of mean calm. The workbook gives **4.464917 days**, 58.08% longer.

Kuwashima and Hogben's wave-height report R183 dates from [May 1984, reference 4](https://www.jstage.jst.go.jp/article/jinnavib/84/0/84_KJ00004996751/_pdf/-char/en#page=6). Their 1986 article, [*The estimation of wave height and wind speed persistence statistics from cumulative probability distributions*](https://doi.org/10.1016/0378-3839%2886%2990004-9), appeared in *Coastal Engineering* 9, 563–590. The coefficient comparison uses the EquiMar restatement.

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

Warning: The assumed workbook variant uses C for A and beta. EquiMar Appendix B.1 uses k for A and beta at zero location. Mean calm and storm durations can differ substantially.

Hs is below 2.5 m with probability 0.776. The mean calm spell lasts 4.465 days and the mean storm 1.292 days. A calm spell is shorter than its mean with probability 0.792 and shorter than half its mean with probability 0.691. The unrounded P_below, mean calm duration and three CDF values in the result agree with digitalmodel issue 7835 golden case 1 (P = 0.77559454, tau_l = 4.46491738 days, CDF 0.6908663, 0.79196677 and 0.84449843) to 1e-6 relative. That case checks the workbook formulas. The issue gives no storm duration; the mean storm duration is derived independently here as tau_g = A z^(-beta)/24, which equals tau_l Q/P.
