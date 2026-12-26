# `equipment_pad_bearing_check`

`equipment_pad_bearing_check` checks a rigid equipment pad on soil: the peak bearing pressure against a stated allowable or the IBC 2021 Table 1806.2 presumptive value, overturning about the toe, sliding resistance and the anchor uplift per side. The lateral force is a seismic Fp (for example from `nonstructural_seismic_force`) or a nominal wind force W. Bearing takes the larger peak pressure of the dead load D alone and of the bearing combination, ASCE 7-16 12.4.2.3 (5) (1.0 + 0.14 SDS) D + 0.7 Eh or 2.4.1 (5) D + 0.6 W. Overturning, sliding and anchor uplift use the stability combination, 12.4.2.3 (8) (0.6 - 0.14 SDS) D + 0.7 Eh or 2.4.1 (7) 0.6 D + 0.6 W. The pressure is trapezoidal for e <= L / 6 and triangular over 3 (L / 2 - e) otherwise. Sliding resistance is the Table 1806.2 friction coefficient times the dead load, or for class 5 the cohesion times the contact area, not more than half the dead load (1806.3.2); without a soil class the sliding check is not established and the verdict is null. It is a port of digitalmodel `structural.equipment_support.equipment_pad_bearing_check`, part of digitalmodel issue 8061. Not checked: passive lateral bearing, pad flexure and punching, and anchor design to ASCE 7-16 13.4.2. The inputs below are a synthetic pad chosen for hand arithmetic.

Prompt:

> A 200 kN skid stands on a 4 m by 3 m concrete pad of 72 kN on sand (IBC class 4). Its seismic force Fp is 40 kN at 1.5 m above the pad base, SDS is 1.0 g and the anchor lines are 2 m apart. Does the pad pass bearing, overturning and sliding?

Arguments:

```json
{
  "equipment_weight_kn": 200,
  "pad_length_m": 4,
  "pad_width_m": 3,
  "soil_class": 4,
  "lateral_load": "seismic",
  "lateral_force_kn": 40,
  "sds": 1,
  "force_height_m": 1.5,
  "pad_weight_kn": 72,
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
  "bearing_combination": "ASCE 7-16 12.4.2.3 (5): (1.0 + 0.14 SDS) D + 0.7 Eh",
  "bearing_vertical_kn": 310.08000000000004,
  "bearing_eccentricity_m": 0.1354489164086687,
  "bearing_full_contact": true,
  "bearing_contact_length_m": 4,
  "bearing_q_max_kpa": 31.090000000000003,
  "bearing_q_min_kpa": 20.590000000000003,
  "bearing_allowable_kpa": 95.76051796067168,
  "bearing_allowable_source": "IBC 2021 Table 1806.2, class 4",
  "bearing_utilisation": 0.3246640751543188,
  "overturning_combination": "ASCE 7-16 12.4.2.3 (8): (0.6 - 0.14 SDS) D + 0.7 Eh",
  "overturning_resisting_moment_knm": 250.23999999999998,
  "overturning_moment_knm": 42,
  "overturning_ratio": 5.958095238095238,
  "sliding_demand_kn": 28,
  "sliding_resistance_kn": 31.279999999999998,
  "sliding_ratio": 1.117142857142857,
  "sliding_basis": "friction coefficient x dead load (IBC Table 1806.2)",
  "anchor_tension_per_side_kn": 0,
  "anchor_shear_kn": 28,
  "soil_class": 4,
  "soil_vertical_kpa": 95.76051796067168,
  "soil_friction_coefficient": 0.25,
  "soil_cohesion_kpa": null
}
```

The dead load is 200 + 72 = 272 kN. Under combination (5) the vertical load is 1.14 x 272 = 310.08 kN and the moment 0.7 x 40 x 1.5 = 42 kN m, so e = 0.135 m, within L / 6 = 0.667 m, and q_max = 310.08 / 12 x (1 + 6 x 0.135 / 4) = 31.09 kPa against 2000 psf = 95.76 kPa (utilisation 0.325). Overturning: 0.46 x 272 x 2 = 250.24 kN m against 42 kN m (ratio 5.96). Sliding: 0.25 x 0.46 x 272 = 31.28 kN against 0.7 x 40 = 28 kN (ratio 1.117). The anchors carry no uplift: 42 / 2 - 0.46 x 200 / 2 is below zero.
