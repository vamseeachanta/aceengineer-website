# `equipment_pad_bearing_check`

`equipment_pad_bearing_check` checks a rigid equipment pad on soil: the peak bearing pressure against a stated allowable or the IBC 2021 Table 1806.2 presumptive value, overturning about the toe, sliding resistance and the anchor uplift per side. The lateral force is a nominal (unfactored) seismic Fp (for example from `nonstructural_seismic_force`) or a nominal wind force W; the tool applies the 0.7 or 0.6 factor itself. `eccentricity_m` is the offset of the equipment weight along L, positive in the direction of the lateral force (it then adds to the overturning moment). Bearing takes the largest peak pressure of the dead load D alone and of both lateral combinations: for seismic the ASD combinations of ASCE 7-16 2.4.5, (8) (1.0 + 0.14 SDS) D + 0.7 Eh (increased D) and (10) (0.6 - 0.14 SDS) D + 0.7 Eh (reduced D); for wind 2.4.1 (5) D + 0.6 W and (7) 0.6 D + 0.6 W. At partial contact the reduced-D combination can give the higher peak. Overturning, sliding and anchor uplift use the reduced-D combination. The pressure is trapezoidal for e <= L / 6 and triangular over 3 (L / 2 - e) otherwise; for e >= L / 2 there is no bearing and the check fails. Sliding resistance is the Table 1806.2 friction coefficient times the dead load, or for class 5 the cohesion times the contact area (B times the contact length of the reduced-D combination), not more than half the dead load (1806.3.2). Without a soil class the sliding check is not established: the verdict is null when a lateral force acts and no other check fails, false when another check fails, and true when there is no lateral force. It is a port of digitalmodel `structural.equipment_support.equipment_pad_bearing_check` with the fixes of digitalmodel pull request 8134, part of digitalmodel issue 8061. In ASCE 7-16 the seismic combinations are in 2.4.5, not 12.4.2.3. The item numbers 2.4.1 (5), (7) and 2.4.5 (8), (10) follow the ASCE 7-16 ASD table reproduced in AJER 9(5), 2020, Table 1 (the ASCE 7-16 text itself was not read). Not checked: passive lateral bearing, pad flexure and punching, and anchor design to ASCE 7-16 13.4.2. The inputs below are a synthetic pad chosen for hand arithmetic.

Prompt:

> A 200 kN skid stands on a 4 m by 3 m concrete pad of 72 kN on gravel (IBC class 3). Its seismic force Fp is 60 kN, the code minimum for this unit, at 1.5 m above the pad base, SDS is 1.0 g and the anchor lines are 2 m apart. Does the pad pass bearing, overturning and sliding?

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

The seismic force is at the ASCE 7-16 Eq. 13.3-3 floor: 0.3 x 1.0 x 1.0 x 200 = 60 kN. The dead load is 200 + 72 = 272 kN and the moment 0.7 x 60 x 1.5 = 63 kN m. Under the increased-D combination the vertical load is 1.14 x 272 = 310.08 kN, so e = 0.2032 m, within L / 6 = 0.667 m, and q_max = 310.08 / 12 x (1 + 6 x 0.2032 / 4) = 33.72 kPa against 3000 psf = 143.64 kPa (utilisation 0.235). Under the reduced-D combination, 0.46 x 272 = 125.12 kN with e = 0.5035 m gives 18.30 kPa, and D alone 272 / 12 = 22.67 kPa, so the increased-D combination governs. Overturning: 125.12 x 2 = 250.24 kN m against 63 kN m (ratio 3.97). Sliding: 0.35 x 125.12 = 43.79 kN against 0.7 x 60 = 42 kN (ratio 1.043). The anchors carry no uplift: 63 / 2 - 0.46 x 200 / 2 is below zero. On sand (class 4, friction 0.25) the same pad fails sliding: 31.28 kN against 42 kN.
