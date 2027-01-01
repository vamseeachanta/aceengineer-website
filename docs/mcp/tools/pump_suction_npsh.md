# `pump_suction_npsh`

`pump_suction_npsh` calculates the net positive suction head available (NPSHa) from the absolute surface and vapour pressures, the liquid level above the pump datum and the suction loss. It reports the margin on the maker's NPSHr and checks NPSHa against the required ratio times NPSHr. Supply the ratio and its basis. No margin is built in. Supply discharge pressure, height and loss together to include total dynamic head. The calculation follows digitalmodel `process_piping.npsh`.

The report states `PASS` when the available head meets the requirement and `FAIL` when it falls short. If the surface pressure or density is outside its ordinary range, the server replaces a passing verdict with `CHECK_UNITS`. The report keeps the calculated heads and ratios and withholds the verdict until the input units are confirmed. A failing verdict remains `FAIL`.

Prompt:

> A pump draws liquid of 998 kg/m³ from an open sump at 101.325 kPa absolute whose surface is 2 m above the pump datum. The vapour pressure is 2.3 kPa absolute, the suction loss 0.8 m and the maker's NPSHr 4 m. Is the suction head enough at a required ratio of 1.3, and what total head delivers it to a vented tank at 101.325 kPa absolute, 30 m above the datum, with 5 m of discharge loss?

Arguments:

```json
{
  "surface_pressure_kpa_abs": 101.325,
  "vapour_pressure_kpa_abs": 2.3,
  "density_kg_m3": 998,
  "surface_height_m": 2,
  "suction_loss_m": 0.8,
  "npshr_m": 4,
  "required_ratio": 1.3,
  "ratio_basis": "invented example margin",
  "discharge_pressure_kpa_abs": 101.325,
  "discharge_height_m": 30,
  "discharge_loss_m": 5
}
```

Result:

```json
{
  "pressure_head_m": 10.352980488976813,
  "vapour_head_m": 0.23500473846184722,
  "static_head_m": 2,
  "loss_head_m": 0.8,
  "npsha_m": 11.317975750514965,
  "npshr_m": 4,
  "margin_m": 7.3179757505149645,
  "margin_ratio": 2.829493937628741,
  "required_ratio": 1.3,
  "pass_fail": "PASS",
  "tdh_pressure_head_m": 0,
  "tdh_static_head_m": 28,
  "tdh_velocity_head_m": 0,
  "tdh_loss_head_m": 5.8,
  "tdh_m": 33.8,
  "required_npsha_m": 5.2
}
```

Warning: NPSHr is taken at the duty flow from the pump maker; it is not checked here.

Hand check: (101,325 - 2,300) / (998 x 9.80665) + 2 - 0.8 = 11.318 m, against 1.3 x 4 = 5.2 m: PASS. TDH = 0 + (30 - 2) + 0 + 0.8 + 5 = 33.8 m.

Limits: absolute pressures, heights from the impeller eye centreline, velocity heads at the surface and the discharge taken as zero. Dissolved-gas release, transient suction pressure, NPSHr correction for liquids other than cold water, inducers and suction-specific-speed checks are not covered.

## Continual improvement

Compare the hand calculation with a published pump example when one gives the pressure basis, datum, losses and manufacturer's NPSHr at the same duty point.
