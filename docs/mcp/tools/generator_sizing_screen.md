# `generator_sizing_screen`

`generator_sizing_screen` sizes a set of gensets for a site load. Each manufacturer derating rate gives a linear factor f = 1 - rate / 100 x max(0, site - threshold) / step, with a step of 100 m for altitude and 1 C for temperature; the combined factor is their product. The required rated output is the peak load divided by the combined factor, and the required rated kVA is that output divided by the load power factor; the same factor derates the kW and the kVA rating (assumed). The running unit count is the larger of the rated kW divided by the unit kW rating and the rated kVA divided by the unit nameplate kVA, each rounded up, with a ratio on a whole number counted as on it, because the load power factor and the unit's rated power factor can differ; the installed count adds the redundancy (n, n+1, n+2 or 2n). The initial voltage dip on the largest block step follows the impedance method of motor-starting studies (IEEE 3002.7, cited by title; the attribution is assumed, as the clause text was not checked): the step apparent power S, in per unit of the N running units' nameplate kVA, gives dip = Xd'' S / (1 + Xd'' S). Excitation recovery and the engine speed effects that follow can deepen the dip, so the maximum transient dip is not verified. It is a port of digitalmodel `power.generator_sizing.generator_sizing_screen`, part of digitalmodel issue 8065. Not established: ISO 8528-1 site derating factors (assumed: ISO 8528-1 leaves site derating to the manufacturer, and no published factors are held), so without the manufacturer rates the rated output, the unit count and the dip are not established. Without both the unit kW rating and its nameplate kVA the unit count and the dip are not established. Voltage regulator action, the motor power factor and the engine transient frequency dip are not modelled. The inputs below are a synthetic site chosen for hand arithmetic.

Prompt:

> A site load profile of 900, 1800 and 1200 kW at 0.8 power factor sits at 1500 m and 40 C. The 1000 kW / 1250 kVA gensets derate 1 % for each hundred metres above 1000 m and 0.5 % per C above 25 C, with an Xd'' of 0.15 pu. How many units are needed with n+1 redundancy, and what is the voltage dip on a 400 kW block step with 600 kVA of motor starting?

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
  "xd_subtransient_pu": 0.15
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
  "voltage_dip_pct": 4.21455938697318,
  "derating_factor_altitude": 0.95,
  "derating_factor_temperature": 0.925,
  "derating_factor_combined": 0.87875
}
```

Warning: voltage dip is the initial dip on the nameplate kVA of the N running units; excitation recovery and engine speed effects are not modelled, so the maximum transient dip is not verified; the engine transient frequency dip is not checked here

The altitude factor is 1 - 0.01 x 500 / 100 = 0.95 and the temperature factor 1 - 0.005 x 15 = 0.925, so the combined factor is 0.87875. The 1800 kW peak needs 1800 / 0.87875 = 2048.364 kW of rated output, and 2048.364 / 0.8 = 2560.455 kVA: 2.048 units on either limit, so 3 running units of 1000 kW / 1250 kVA, and 4 installed for n+1. The step is 600 + 400 / 0.8 = 1100 kVA on 3 x 1250 kVA, so S = 0.29333 and the initial dip is 0.15 x 0.29333 / (1 + 0.15 x 0.29333) = 4.215 %. No dip limit is an input, so none is judged.
