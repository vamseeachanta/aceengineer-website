# `sea_state_response`

`sea_state_response` returns the short-term response of one motion of a floating unit in one sea state: the significant amplitude, the most probable and the expected largest response over a stated duration, the mean zero-crossing response period and the spectral bandwidth. The sea state is a JONSWAP or Pierson-Moskowitz spectrum; the RAO is a table of amplitude against wave period, interpolated linearly in frequency and never extrapolated. The tool states the share of the spectrum energy that the table covers and refuses a table that covers less than 95 %, because digitalmodel scales the energy in the table's band up to Hs. It is a screening estimate and approves no design. The inputs below are invented.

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
  "significant_amplitude": 0.8074262037589086,
  "significant_double_amplitude": 1.6148524075178172,
  "rms": 0.4037131018794543,
  "most_probable_largest": 1.5067758582806,
  "expected_largest": 1.569211868565903,
  "response_unit": "m",
  "response_period_tz_s": 10.199037569440248,
  "exposure_hours": 3,
  "response_cycles": 1058.9234451258849,
  "bandwidth_epsilon": 0.29517295092950363,
  "response_m0": 0.16298426862913065,
  "response_m2": 0.061856741946255414,
  "spectrum_share_covered": 0.9933962448017624,
  "table_period_range_s": [
    3,
    40
  ]
}
```
