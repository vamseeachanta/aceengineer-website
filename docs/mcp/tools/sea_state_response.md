# `sea_state_response`

`sea_state_response` estimates the significant amplitude, most probable largest response, expected largest response, mean zero-crossing period and spectral bandwidth of one motion of a floating unit. Use it for screening only.

Enter a significant wave height Hs above 0 and up to 25 m, a peak period Tp from 2 to 30 s and an exposure above 0 and up to 24 h. For JONSWAP, supply gamma from 1 to 7. For Pierson-Moskowitz, omit gamma. Supply 3 to 200 distinct periods from 1 to 100 s and an RAO amplitude from 0 to 1000 m/m or deg/m at each period. The table must give a nonzero response.

The tool interpolates the RAO linearly in frequency and never extrapolates. It reports the share of spectrum energy covered by the table. The table must include the spectral peak and cover at least 95 % of the energy because digitalmodel scales the energy in that band to Hs.

The exposure must span at least **152 response cycles** (duration divided by the response period Tz). This is sufficient to keep digitalmodel's large-sample estimates within 1 % of the finite-sample Rayleigh values for independent peaks. At 152 cycles the most probable largest response is 0.999890 % low and the expected largest response is 0.729787 % high. This comparison assumes a narrow-band response. The tool warns when the bandwidth exceeds 0.6.

The inputs below are invented.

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

## Continual improvement

Check the narrow-band assumption against a published response record with measured peaks and a matching RAO table.
