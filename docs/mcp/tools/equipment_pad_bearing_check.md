# `equipment_pad_bearing_check`

This screen checks bearing, overturning and sliding for a rigid rectangular pad on soil. The verdict covers the pad checks only. For anchor uplift, give both the anchor spacing and the equipment mounting height.

## Inputs and assumptions

Give positive equipment weight (up to 1,000,000 kN), length L along the lateral force and width B (each up to 100 m). Supply an IBC soil class (integer 1 through 5), a positive allowable bearing pressure up to 10,000 kPa, or both. A stated allowable takes precedence. When using presumptive values, the screen assumes the building official accepts the soil classification. Without a class, sliding remains unresolved under lateral demand. The verdict is then null unless another check fails. With no lateral demand, sliding does not prevent a pass.

Choose `seismic` (default) or `wind`. Seismic loading requires SDS from 0 to 3 g. Supply nominal, unfactored Fp or W. Force and pad weight each range from 0 to 1,000,000 kN. Force height above the pad base ranges from 0 to 100 m. The equipment weight offset `eccentricity_m` ranges from −50 to 50 m along L, positive in the force direction. These four quantities default to zero. Numeric fields accept finite numbers or numeric text. Each run checks one force direction. For reversible loads, run both directions by reversing the sign of the offset and use the governing result for each check.

Use `anchor_spacing_m` only for two anchor lines symmetric about the pad center, spaced more than 0 and at most 100 m apart along L. Omit it for other layouts. With spacing, the tool reports the total anchor shear. For uplift, give `mounting_height_m` from zero to `force_height_m`, inclusive. Measure both heights from the pad base at the soil interface. Use zero only if the mounting surface coincides with that base. Without the mounting height the tool returns null uplift and a warning when spacing is supplied. It never infers thickness from pad weight.

The tool excludes passive lateral bearing, pad flexure, punching and anchor design to ASCE 7-16 §13.4.2. Anchor demands exclude overstrength.

## Method

Dead load D includes equipment and pad weight. The wind combinations are D + 0.6 W and 0.6 D + 0.6 W. The seismic combinations are (1.0 + 0.14 SDS) D + 0.7 Eh and (0.6 − 0.14 SDS) D + 0.7 Eh. The ASCE 7-16 item numbers in §§2.4.1 (5), (7) and 2.4.5 (8), (10) follow AJER 9(5), Table 1. The original ASCE text was not independently checked.

- **Bearing** uses the highest peak pressure under D alone and both lateral combinations. At resultant eccentricity e ≤ L/6 the pressure is trapezoidal. For L/6 < e < L/2 it is triangular over length 3(L/2 − e), with peak 2P / [3B(L/2 − e)]. At e ≥ L/2 the resultant lies at or beyond the pad edge and no compressive bearing equilibrium exists. The tool returns no pressure and zero contact length, and bearing fails.
- **Overturning and friction** use reduced D. For classes 1 through 4, resistance equals the friction coefficient times the reduced vertical load.
- **Class 5 sliding** uses the lower resistance of the two lateral combinations. For each, multiply cohesion by B times its contact length and cap the result at half its vertical load (IBC 2021 Table 1806.2, footnote b, and §1806.3.2). `sliding_contact_area_m2` belongs to the governing combination. Reduced D wins a tie.
- **Anchor uplift** uses the largest tension on either line under D alone or either lateral combination. For factored horizontal force H, the pad moment is H × `force_height_m`. The lateral moment at the equipment base is M = H × (`force_height_m` − `mounting_height_m`). For equipment weight W_e, dead load factor k, signed offset x and spacing d, tension is max(0, |M + k W_e x| / d − k W_e / 2). The pad weight provides no clamping force. With W_e = 150 kN, x = 0.2 m, d = 1.5 m and wind of 60 kN at 2 m above the mount, reduced D gives (72 + 18) / 1.5 − 45 = 15 kN.

The screen ports digitalmodel `structural.equipment_support.equipment_pad_bearing_check` (issue 8061). The website also compares both capped resistances and uses the equipment offset and mounting height for uplift. The historical engine fixtures omit mounting height.

## Raised mounting surface

A 100 kN unit sits on a 4 m by 3 m pad on class 3 gravel. Assume a uniform 0.40 m concrete thickness and 24 kN/m³ unit weight, giving 115.2 kN of pad weight. Enter `mounting_height_m = 0.40` and `force_height_m = 0.65`. For this statics example take nominal seismic force 30 kN, SDS = 1 g, offset −1.1 m and symmetric anchor lines 1 m apart.

The horizontal demand is 0.7 × 30 = 21 kN. Its moment is 13.65 kN m at the soil and 5.25 kN m at the mount. Increased D gives P = 1.14 × 215.2 = 245.328 kN and a net moment magnitude of 125.4 − 13.65 = 111.75 kN m at the soil. Peak bearing is (245.328 + 6 × 111.75 / 4) / 12 = **34.41275 kPa**.

The weight acts 1.1 − 0.5 = 0.6 m beyond the compression line. Gravity alone gives 60 kN uplift. Increased D gives (114 × 0.6 − 5.25) / 1 = **63.15 kN**, which governs over reduced D at (46 × 0.6 − 5.25) / 1 = 22.35 kN. The pad passes its three checks. Anchor capacity remains unchecked.

## Worked example

Prompt:

> A 200 kN skid stands on a 4 m by 3 m concrete pad of 72 kN on gravel (IBC class 3). Its seismic force Fp is 60 kN at 1.5 m above the pad base. SDS is 1.0 g. The skid mounts 0.25 m above the pad base on two anchor lines 2 m apart about the pad center. Does the pad pass bearing, overturning and sliding?

Arguments:

```json
{
  "equipment_weight_kn": 200,
  "pad_length_m": 4,
  "pad_width_m": 3,
  "soil_class": 3,
  "lateral_load": "seismic",
  "lateral_force_kn": 60,
  "sds": 1,
  "force_height_m": 1.5,
  "pad_weight_kn": 72,
  "mounting_height_m": 0.25,
  "anchor_spacing_m": 2
}
```

Result:

```json
{
  "within_limits": true,
  "failed_checks": [],
  "not_established": [],
  "lateral_load": "seismic",
  "bearing_combination": "ASCE 7-16 2.4.5 (8), increased D: (1.0 + 0.14 SDS) D + 0.7 Eh",
  "bearing_vertical_kn": 310.08000000000004,
  "bearing_eccentricity_m": 0.20317337461300308,
  "bearing_full_contact": true,
  "bearing_contact_length_m": 4,
  "bearing_q_max_kpa": 33.715,
  "bearing_q_min_kpa": 17.965000000000003,
  "bearing_allowable_kpa": 143.64077694100752,
  "bearing_allowable_source": "IBC 2021 Table 1806.2, class 3",
  "bearing_utilisation": 0.23471747172355223,
  "overturning_combination": "ASCE 7-16 2.4.5 (10), reduced D: (0.6 - 0.14 SDS) D + 0.7 Eh",
  "overturning_resisting_moment_knm": 250.23999999999998,
  "overturning_moment_knm": 63,
  "overturning_ratio": 3.9720634920634916,
  "sliding_demand_kn": 42,
  "sliding_resistance_kn": 43.791999999999994,
  "sliding_ratio": 1.0426666666666666,
  "sliding_basis": "friction coefficient x dead load (IBC Table 1806.2)",
  "sliding_contact_area_m2": 12,
  "anchor_tension_per_side_kn": 0,
  "anchor_shear_kn": 42,
  "soil_class": 3,
  "soil_vertical_kpa": 143.64077694100752,
  "soil_friction_coefficient": 0.35,
  "soil_cohesion_kpa": null
}
```

With Ip = 1, the ASCE 7-16 Eq. 13.3-3 floor gives Fp = 0.3 × 1 × 1 × 200 = 60 kN. Dead load is 272 kN and lateral moment is 0.7 × 60 × 1.5 = 63 kN m. Increased D gives P = 310.08 kN and e = 63 / 310.08 = 0.2032 m. Peak pressure is (310.08 + 6 × 63 / 4) / 12 = 33.715 kPa against 143.641 kPa. Reduced D gives 18.302 kPa and D alone gives 22.667 kPa.

The overturning ratio is 250.24 / 63 = 3.972. Sliding resistance is 0.35 × 125.12 = 43.792 kN against 42 kN, a ratio of 1.043. The lateral moment at the mount is 42 × (1.5 − 0.25) = 52.5 kN m. Neither anchor line lifts because 52.5 / 2 is less than 0.46 × 200 / 2. On class 4 sand, sliding fails with 0.25 × 125.12 = 31.28 kN against 42 kN.

## Continual improvement

Refresh parity when the engine accounts for mounting elevation, eccentric weight and both capped resistances. Keep the independent checks for opposing offsets and uplift on either anchor line.
