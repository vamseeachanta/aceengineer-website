# `drilling_riser_top_tension`

`drilling_riser_top_tension` returns the minimum top tension of a marine drilling riser by the API RP 16Q method, as digitalmodel implements it. The minimum slip-ring tension is the flooded weight times f_wt, less the buoyancy times f_bt, plus the mud column less the seawater column over the bore; the tool returns each part. The top tension scales it by N / (Rf (N - n)) and the fleet-angle factor, for all tensioners and for one lost. f_wt and f_bt are the values digitalmodel holds from the ABS Guidance Notes on Drilling Riser Analysis (2017). The edition of the API clause is not established. Production risers are refused. The inputs below are invented.

Prompt:

> An invented drilling riser weighs 9,000 kN flooded in water and carries 7,000 kN of net buoyancy. Its bore is 0.4826 m, it is full of 1,500 kg per cubic metre mud over 1,520 m, and the seawater of 1,025 kg per cubic metre stands 1,500 m above the slip ring. It hangs from 6 tensioners with an efficiency of 0.9 and a fleet-angle factor of 1.02. What is its minimum top tension with one tensioner lost?

Arguments:

```json
{
  "riser_type": "drilling",
  "flooded_weight_kn": 9000,
  "buoyancy_kn": 7000,
  "bore_m": 0.4826,
  "mud_kg_m3": 1500,
  "mud_column_m": 1520,
  "seawater_kg_m3": 1025,
  "sea_column_m": 1500,
  "tensioners": 6,
  "efficiency": 0.9,
  "fleet_factor": 1.02
}
```

Result:

```json
{
  "weight_term_kn": 9450,
  "weight_tolerance_kn": 450.0000000000004,
  "buoyancy_term_kn": -6720,
  "buoyancy_loss_kn": 280.0000000000002,
  "contents_term_kn": 1331.9307640441605,
  "slip_ring_tension_min_kn": 4061.9307640441602,
  "tensioner_factor_all_units": 1.111111111111111,
  "tensioner_factor_one_lost": 1.3333333333333333,
  "top_tension_all_units_kn": 4603.521532583381,
  "tensioner_lost_allowance_kn": 920.7043065166772,
  "top_tension_one_lost_kn": 5524.225839100058,
  "f_wt": 1.05,
  "f_bt": 0.96,
  "fleet_factor": 1.02
}
```
