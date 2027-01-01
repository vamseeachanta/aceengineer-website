# `generator_sizing_screen`

`generator_sizing_screen` sizes a set of gensets for a site load. Each manufacturer derating rate gives a linear factor f = 1 - rate / 100 x max(0, site - threshold) / step, with a step of 100 m for altitude and 1 C for temperature; the combined factor is their product. The required rated output is the peak load divided by the combined factor, and the required rated kVA is that output divided by the load power factor; the same factor derates the kW and the kVA rating (assumed).

The running unit count is the larger of the rated kW divided by the unit kW rating and the rated kVA divided by the unit's kVA capacity at the load power factor, each rounded up, with a ratio on a whole number counted as on it; the installed count adds the redundancy (n, n+1, n+2 or 2n). The kVA capacity is the nameplate kVA times k, the maker's kVA multiplier at the load power factor (`kva_factor`). At or above the unit's rated power factor (unit kW / unit kVA) k is 1 when not given. Below it the alternator windings run hotter and the maker derates the kVA (STAMFORD AGN 113 issue D, page 4, gives 0.95 at 0.7 lagging and 0.84 at 0.2 lagging down to zero), so without k the count and the dip are not established. The multiplier changes the count only: the reactance stays on the nameplate base.

The initial voltage dip on the largest block step treats the step and the motor start as constant impedances at their own power factors, lagging, behind the subtransient reactance Xd'' of the N running units at 1 pu EMF. On the base B = N x nameplate kVA the step is P = step kW and Q = P tan(acos PF), the motor start is the motor kVA at `motor_pf`, their admittances add as g - jb, and |V| = 1 / sqrt((1 + Xd'' b)^2 + (Xd'' g)^2), dip = 100 (1 - |V|). Each supplied power factor must be greater than zero and at most 1. STAMFORD AGN 003 issue E, page 4, describes how dip falls as load power factor approaches unity. The impedance method of motor-starting studies is cited from IEEE 3002.7 by title; the attribution is assumed, as the clause text was not checked. With motor starting kVA but no motor starting power factor the dip is not established. `step_kva` is the arithmetic sum of the motor kVA and step kW / PF and is not the base of the dip. Excitation recovery and the engine speed effects that follow can deepen the dip, so the maximum transient dip is not verified.

The tool is a port of digitalmodel `power.generator_sizing.generator_sizing_screen`, part of digitalmodel issue 8065; the kVA multiplier and the complex-impedance dip are not yet in the engine. Not established: ISO 8528-1 site derating factors (assumed: ISO 8528-1 leaves site derating to the manufacturer, and no published factors are held), so without the manufacturer rates the rated output, the unit count and the dip are not established. Without both the unit kW rating and its nameplate kVA the unit count and the dip are not established. Voltage regulator action and the engine transient frequency dip are not modelled.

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
  "voltage_dip_pct": 3.3174883993637216,
  "derating_factor_altitude": 0.95,
  "derating_factor_temperature": 0.925,
  "derating_factor_combined": 0.87875
}
```

Warning: voltage dip is the initial dip on the nameplate kVA of the N running units; excitation recovery and engine speed effects are not modelled, so the maximum transient dip is not verified; the engine transient frequency dip is not checked here

The report shows the arithmetic sum of step and motor kVA as `step_kva` = 400 / 0.8 + 600 = 1100 kVA. The two loads have different power factors. Adding their real and reactive components separately gives a combined apparent power of sqrt(640² + 849.909²) ≈ 1063.929 kVA at nominal voltage.

The altitude factor is 1 - 0.01 x 500 / 100 = 0.95 and the temperature factor 1 - 0.005 x 15 = 0.925, so the combined factor is 0.87875. The 1800 kW peak needs 1800 / 0.87875 = 2048.364 kW of rated output, and 2048.364 / 0.8 = 2560.455 kVA: the load power factor equals the rated 1000 / 1250 = 0.8, so k = 1 and both limits give 2.048 units, so 3 running units of 1000 kW / 1250 kVA, and 4 installed for n+1. On B = 3 x 1250 = 3750 kVA the step is 400 + j300 and the motor start 600 x (0.4 + j0.9165) = 240 + j549.909, so g = 640 / 3750 = 0.170667 and b = 849.909 / 3750 = 0.226642. |V| = 1 / sqrt(1.033996^2 + 0.0256^2) = 0.966825 and the initial dip is 3.317 %. No dip limit is an input, so none is judged.
