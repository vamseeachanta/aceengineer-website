# `sn_fatigue_life`

Units: every stress range is read in MPa. `pass_fail` is `CHECK_UNITS` when the check would pass but the histogram looks as if it mixes GPa and MPa: a stress range below 1 MPa is more than 10 times smaller than the next one, or the list is in order only when that value is read in GPa. When the largest stress range is below 20 MPa, the reply asks whether the list is in ksi and gives the damage for both readings. A pass must hold under both readings and clear the separate mixed-unit check. A list in ksi with a largest value of 20 or more (138 MPa) is not detected. The reply repeats the stress ranges as read.

Below 1e4 allowable cycles: the S-N curve is outside its range there. The tool still gives the allowable cycles, damage and life from the same curve formula, with a warning that names the stress range. `pass_fail` is then `OUTSIDE_CURVE_RANGE`, never `PASS`; it is `FAIL` only when the bins within the curve range alone exceed `allowable_damage`. The calculator pages give the same number with the same warning and no PASS. Before PRO-141 the tool refused such a histogram.

Prompt:

> Check the fatigue life of a DNV-RP-C203 class F weld in air on 25 mm plate. It sees 10,000 cycles at 90 MPa in every 1 year. Use a design life of 25 years and an allowable damage of 1.

Arguments:

```json
{
  "detail_class": "F",
  "environment": "air",
  "thickness_mm": 25,
  "stress_histogram": [{"stress_range_mpa": 90, "cycles": 10000}],
  "histogram_period_years": 1,
  "design_life_years": 25,
  "allowable_damage": 1
}
```

Result:

```json
{
  "pass_fail": "PASS",
  "miner_damage_over_design_life": 0.2544881338024444,
  "allowable_damage": 1,
  "fatigue_life_years": 98.23640743661215,
  "fatigue_life_basis": "time for Miner damage to reach allowable_damage",
  "sn_curve": {"m1": 3, "log10_a1": 11.855, "m2": 5, "log10_a2": 15.091, "slope_change_cycles": 10000000, "thickness_exponent_k": 0.25, "reference_thickness_mm": 25},
  "bins": [{"stress_range_mpa": 90, "thickness_corrected_stress_range_mpa": 90, "cycles": 10000, "allowable_cycles": 982364.0743661216, "damage_per_histogram_period": 0.010179525352097776}]
}
```
