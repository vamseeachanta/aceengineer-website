# `riser_min_top_tension`

`riser_min_top_tension` returns the minimum top tension of a marine drilling riser by the API RP 16Q rule, with one tensioner lost, and each part of the sum: the pipe, the buoyancy, the contents, the two tolerances, the tensioner lost and the fleet angle. It is a port of digitalmodel `drilling_riser.stackup.minimum_slip_ring_tension` and `drilling_riser.assembly.minimum_top_tension_16q`:

- T_SRmin = Ws f_wt − Bn f_bt + Ai (γm Hm − γw Hw)
- T_min = T_SRmin × N / (Rf (N − 1)) × fleet-angle factor

f_wt 1.05 and f_bt 0.96 are the values digitalmodel holds, cited there to the ABS Guidance Notes on Drilling Riser Analysis (2017), Section 3, Subsection 3, item iii). The user may replace them. Seawater is 1025 kg/m³, the digitalmodel value; weights use g = 9.80665 m/s². The tensioner efficiency Rf has no default, because digitalmodel holds no value for it. The edition of API RP 16Q is not established. The tool refuses a production riser, whose top tension follows from its own design basis. It is a screening estimate and approves no design; it gives no verdict. The inputs below are invented.

Prompt:

> An invented drilling riser has a submerged steel weight of 6,000 kN with its bore flooded, 4,500 kN of buoyancy lift and a 0.48 m bore. It holds 1,400 kg/m³ mud over a 1,525 m column, with 1,500 m of seawater above the point of consideration. Give its minimum top tension with one of its 6 tensioners lost, at a tensioner efficiency of 0.9, and each part of the sum.

Arguments:

```json
{
  "riser_type": "drilling",
  "steel_submerged_weight_kn": 6000,
  "buoyancy_uplift_kn": 4500,
  "internal_diameter_m": 0.48,
  "mud_density_kg_m3": 1400,
  "mud_column_m": 1525,
  "seawater_column_m": 1500,
  "n_tensioners": 6,
  "efficiency": 0.9
}
```

Result:

```json
{
  "minimum_top_tension_kn": 4053.7404294762227,
  "top_tension_none_lost_kn": 3378.1170245635185,
  "slip_ring_tension_kn": 3040.3053221071673,
  "pipe_weight_kn": 6000,
  "buoyancy_kn": -4500,
  "contents_kn": 1060.3053221071673,
  "weight_tolerance_kn": 300,
  "buoyancy_loss_kn": 180,
  "tensioner_lost_kn": 1013.4351073690555,
  "fleet_angle_kn": 0,
  "tensioner_system_factor": 1.3333333333333333,
  "internal_area_m2": 0.18095573684677208
}
```

The parts add up: 6,000 − 4,500 + 1,060.3 + 300 + 180 = 3,040.3 kN at the slip ring, plus 1,013.4 kN for the lost tensioner and the efficiency, gives 4,053.7 kN.
