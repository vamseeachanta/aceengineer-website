# `generator_sizing_screen`

The example needs **3 running units and 4 installed for n+1**. The estimated step dip is **4.0820 %**. Check the manufacturer's transient curve and the engine speed response before applying a voltage limit.

## Unit count

Divide the profile peak by the combined site factor to obtain the required rated kW. Divide again by the load power factor for the required rated kVA. Each manufacturer rate gives a factor of 1 − (rate / 100) × max(0, site − threshold) / interval, where the interval is 100 m or 1 °C. Multiply the altitude and temperature factors together. The screen assumes this product applies to both ratings.

Round up each requirement divided by its corresponding unit capacity and use the larger count. Apply the selected redundancy to that count. Unit kVA capacity equals nameplate kVA times the manufacturer's `kva_factor`. At or above rated power factor (unit kW / unit kVA), the multiplier defaults to 1. Below rated power factor, omitting the multiplier withholds the count and dip. [STAMFORD AGN 113 issue D, page 4](https://www.stamford-avk.com/sites/stamfordavk/files/AGNs/AGN-113_D-Application-General-Guidance-and-Rating-Adjustments.pdf#page=4) gives 0.95 at 0.7 lagging for its alternators. Use the applicable manufacturer's value.

## Step voltage dip

Assume the running generators are unloaded before the step and at rated voltage. For a lagging block load, real power P is `step_load_kw` and reactive power Q is P × tan(acos(power factor)). For a motor start, multiply the starting kVA by `motor_pf` and by sqrt(1 − `motor_pf`²) to get the real and reactive components respectively. Add the real components and the reactive components separately. The magnitude of the resulting complex power is the combined apparent power in kVA.

Divide that magnitude by the running count times unit nameplate kVA to get S in per unit. With x = Xd'' × S, **estimated dip (%) = 100 × x / (1 + x)**. This assumes a purely inductive step of the combined magnitude. The multiplier affects the count only. The reactance stays on the nameplate base.

[STAMFORD AGN 003 issue E, page 4](https://www.stamford-avk.com/sites/stamfordavk/files/2024-04/AGN003_E.pdf#page=4) gives scaling factors for a manufacturer's low-power-factor dip curves. The screen uses no manufacturer curve or scaling factor. Its estimate can miss the maximum transient dip. It omits voltage regulator action and engine speed changes and makes no pass or fail decision.

## Accepted inputs

The server applies `coerce.js`, `validate.js` and the tool's `crossCheck` before `compute`. Numeric fields accept finite numbers, including plain numeric text read by the server. Missing values inside the profile, booleans, malformed text, dates, durations and complex values are refused.

- Supply 1 to 8784 profile loads with a positive peak. Each load, the block step in kW and the motor start in kVA must be between 0 and 10,000,000 inclusive. A step above the profile peak triggers a warning. Only the profile determines the count.
- Supply load power factor, altitude (−500 to 11,000 m) and temperature (−60 to 60 °C). All power factors and the optional kVA multiplier must be greater than zero and at most 1. A positive motor start needs its power factor for the dip.
- Give each optional nonnegative derating rate together with its threshold in the corresponding site range. A loss reaching 100 % within the relative tolerance of 1e-9 is refused. Missing either pair withholds the rated output, count and dip.
- The count needs positive unit kW and nameplate kVA ratings, with kW no greater than kVA and kVA at most 10,000,000. The dip also needs positive `xd_subtransient_pu`. Redundancy can be `n`, `n+1` (default), `n+2` or `2n`.

The tool extends the pinned digitalmodel `power.generator_sizing.generator_sizing_screen` with the kVA multiplier and motor starting power factor. ISO 8528-1, ISO 3046-1 and IEEE 3002.7 attributions are assumed. The editions and clause text have not been checked. Supply manufacturer derating data.

## Worked example

The inputs below are a synthetic site chosen for hand arithmetic; the motor starting power factor 0.4 is assumed.

Prompt:

> A site load profile of 900, 1800 and 1200 kW at 0.8 power factor sits at 1500 m and 40 C. The 1000 kW / 1250 kVA gensets derate 1 % for each hundred metres above 1000 m and 0.5 % per C above 25 C, with an Xd'' of 0.15 pu. How many units are needed with n+1 redundancy, and what is the voltage dip on a 400 kW block step with 600 kVA of motor starting at 0.4 power factor?

Arguments:

```json
{
  "load_profile_kw": [
    900,
    1800,
    1200
  ],
  "step_load_kw": 400,
  "motor_starting_kva": 600,
  "power_factor": 0.8,
  "altitude_m": 1500,
  "ambient_temp_c": 40,
  "redundancy": "n+1",
  "unit_rating_kw": 1000,
  "unit_rating_kva": 1250,
  "altitude_derate_pct_per_100m": 1,
  "derate_above_altitude_m": 1000,
  "temp_derate_pct_per_c": 0.5,
  "derate_above_temp_c": 25,
  "xd_subtransient_pu": 0.15,
  "motor_pf": 0.4
}
```

Result:

```json
{
  "peak_load_kw": 1800,
  "required_site_kw": 1800,
  "required_site_kva": 2250,
  "required_rated_kw": 2048.364153627311,
  "required_rated_kva": 2560.4551920341387,
  "units_running": 3,
  "units_total": 4,
  "redundancy": "n+1",
  "step_kva": 1100,
  "voltage_dip_pct": 4.081998689682841,
  "derating_factor_altitude": 0.95,
  "derating_factor_temperature": 0.925,
  "derating_factor_combined": 0.87875
}
```

Warning: The voltage dip is a screening estimate. Check the manufacturer’s transient curve before applying a dip limit. Regulator action and speed changes are omitted, so the maximum transient dip is not verified. Engine frequency dip is not checked.

The site factors are 1 − 0.01 × 500 / 100 = 0.95 and 1 − 0.005 × 15 = 0.925. Their product is 0.87875. The peak requires 1800 / 0.87875 = 2048.364 kW and 2048.364 / 0.8 = 2560.455 kVA. At the rated power factor of 1000 / 1250 = 0.8, both limits give 2.048 units before rounding up.

The report shows the arithmetic sum `step_kva` = 400 / 0.8 + 600 = 1100 kVA. The block contributes 400 + j300 and the motor contributes 240 + j549.909. Their combined magnitude is sqrt(640² + 849.909²) ≈ 1063.929 kVA. On 3 × 1250 = 3750 kVA, x ≈ 0.15 × 1063.929 / 3750 = 0.0425572. The estimated dip is 4.0820 %.

## Continual improvement

Compare the screening estimate with published alternator transient curves for mixed steps and motor starts.
