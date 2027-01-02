# `hs_persistence`

`hs_persistence` estimates how long significant wave height Hs stays below a working limit. It gives mean calm and storm durations in days and the distribution of calm durations. It uses a two-parameter Weibull fit to Hs and needs no time series. Use these estimates for screening only.

The tool ports the legacy operability workbook through digitalmodel `weather_window.persistence.hs_persistence`. Attribution of the workbook formulas to Kuwashima and Hogben (1986) is **assumed**. For zero location, [EquiMar Appendix B, equations 4–8](https://pure.manchester.ac.uk/ws/portalfiles/portal/36945842/FULL_TEXT.PDF#page=24) uses the Weibull shape `k` in the coefficients A and beta. The workbook uses `C = Gamma(1 + 1/k)^k`. The original paper's formula remains unconfirmed.

## Inputs and calculation

Supply finite JSON numbers for shape `k` from 0.5 to 10, scale `lam_m` and working limit `h_t_m` both greater than 0 and at most 30 m. Optional `x` is a list of 1 to 50 duration ratios from 0 to 100. It defaults to `[0.5, 1, 1.5]`.

MCP also reads plain numeric text such as `"2"` in a numeric field or list entry and accepts a JSON list sent as text for `x`. Direct calls to `compute` require numbers and an actual list. Both paths reject missing required fields, null entries, booleans and malformed numbers.

* With `t = (h_t/lam)^k`, the fraction below the limit is `P_below = 1 - exp(-t)`. Both means use t directly to preserve precision near probability one.
* The workbook coefficients are `A = 35/sqrt(C)` hours and `beta = 0.6 C^0.287`. The tool computes mean storm duration directly as `tau_g = A t^(-beta) / 24` days and mean calm duration as `tau_l = expm1(t) tau_g` days. The workbook has no separate storm check.
* With `h_bar = lam Gamma(1 + 1/k)`, `alpha_l = 0.267 k (h_t/h_bar)^(-0.4)` and `C_l = Gamma(1 + 1/alpha_l)^alpha_l`, the calm-duration probability is `P(tau < x tau_l) = 1 - exp(-C_l x^alpha_l)`.

The tool refuses inputs if the probability rounds to 0 or 1 or a duration calculation overflows.

## Worked example

This example shows the recorded reference result. Floating-point rounding can change the last digit of each duration.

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

Hs is below 2.5 m with probability 0.776. The mean calm spell lasts 4.465 days and the mean storm 1.292 days. Each spell is one continuous interval. A month's total calm time can include several such spells.

A calm spell is shorter than its mean with probability 0.792 and shorter than half its mean with probability 0.691. The probability below the limit, mean calm duration and three distribution values agree with workbook case 1 of digitalmodel issue 7835 to 1e-6 relative.

## Continual improvement

Check the coefficient formulas against the original paper when it becomes available.
