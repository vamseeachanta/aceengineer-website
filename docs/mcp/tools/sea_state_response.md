# `sea_state_response`

`sea_state_response` returns the short-term response of one motion of a floating unit in one sea state: the significant amplitude, the most probable and the expected largest response over a stated duration, the mean zero-crossing response period and the spectral bandwidth. The sea state is a JONSWAP or Pierson-Moskowitz spectrum; the RAO is a table of amplitude against wave period, interpolated linearly in frequency and never extrapolated. The tool states the share of the spectrum energy that the table covers and refuses a table that covers less than 95 %, because digitalmodel scales the energy in the table's band up to Hs. The largest-response figures use digitalmodel's large-sample Rayleigh formulas, so the exposure must hold at least 33 response cycles; from 33 cycles they are within 2 % of the finite-sample Rayleigh values, and below that the tool refuses the exposure. It is a screening estimate and approves no design. The inputs below are invented.

Prompt:

> An invented floating unit has a heave RAO of 0.02 m/m at 3 s, 0.05 at 4 s, 0.1 at 6 s, 0.3 at 8 s, 0.6 at 10 s, 0.85 at 12 s, 0.95 at 14 s and 1 m/m at 16, 20, 25 and 40 s. Give its significant and expected largest heave over 3 hours of a JONSWAP sea with Hs 3 m, Tp 10 s and gamma 3.3.

Arguments:

```json
{
  "hs_m": 3,
  "tp_s": 10,
  "spectrum": "jonswap",
  "gamma": 3.3,
  "rao": [
    {
      "period_s": 3,
      "amplitude": 0.02
    },
    {
      "period_s": 4,
      "amplitude": 0.05
    },
    {
      "period_s": 6,
      "amplitude": 0.1
    },
    {
      "period_s": 8,
      "amplitude": 0.3
    },
    {
      "period_s": 10,
      "amplitude": 0.6
    },
    {
      "period_s": 12,
      "amplitude": 0.85
    },
    {
      "period_s": 14,
      "amplitude": 0.95
    },
    {
      "period_s": 16,
      "amplitude": 1
    },
    {
      "period_s": 20,
      "amplitude": 1
    },
    {
      "period_s": 25,
      "amplitude": 1
    },
    {
      "period_s": 40,
      "amplitude": 1
    }
  ],
  "rao_unit": "m/m",
  "exposure_hours": 3
}
```

Result:

```json
{
  "significant_amplitude": 0.8074685614162755,
  "significant_double_amplitude": 1.614937122832551,
  "rms": 0.40373428070813777,
  "most_probable_largest": 1.5068503677710192,
  "expected_largest": 1.5692898414184107,
  "response_unit": "m",
  "response_period_tz_s": 10.199465262468019,
  "exposure_hours": 3,
  "response_cycles": 1058.8790414083596,
  "bandwidth_epsilon": 0.2952595130319384,
  "response_m0": 0.16300136941891738,
  "response_m2": 0.061858044038806,
  "spectrum_share_covered": 0.9933962448017624,
  "table_period_range_s": [
    3,
    40
  ]
}
```
