# `riser_top_tension`

`riser_top_tension` returns the minimum top tension of a marine drilling riser. It first forms the minimum slip-ring tension from the riser weight in water and its tolerance, the buoyancy lift and its loss, and the bore contents (drilling fluid against the seawater column). It then applies the tensioner-system factor N / (Rf (N - n)) for n of N units lost and the fleet-angle factor. Each part of the sum is returned, with the tension when no unit and when one unit is lost. The weight tolerance and buoyancy factors default to the values digitalmodel holds (1.05 and 0.96) and are stated in the result; the efficiency is rig data and is never assumed. A production riser is refused. The result is a screening value; it checks no tensioner capacity, stroke or dynamic tension. The inputs below are invented.

Prompt:

> An invented marine drilling riser weighs 4,000 kN in water below the slip ring, down to the lower marine riser package, and its buoyancy lifts 2,500 kN net. The bore area is 0.19 square metres, full of 14 kN per cubic metre mud over a column of 1,520 m, against 1,500 m of seawater at 10.05 kN per cubic metre. The rig has 6 tensioners at an efficiency of 0.9 and a fleet-angle factor of 1.02, and 1 unit is lost. Use a weight tolerance factor of 1.05 and a buoyancy factor of 0.96. Give the minimum top tension and each part of it.

Arguments:

```json
{
  "riser_type": "drilling",
  "weight_kn": 4000,
  "buoyancy_kn": 2500,
  "bore_area_m2": 0.19,
  "mud_kn_m3": 14,
  "mud_column_m": 1520,
  "water_kn_m3": 10.05,
  "water_column_m": 1500,
  "tensioners": 6,
  "n_lost": 1,
  "efficiency": 0.9,
  "fleet_factor": 1.02,
  "f_wt": 1.05,
  "f_bt": 0.96
}
```

Result:

```json
{
  "submerged_weight_kn": 4000,
  "weight_tolerance_kn": 200,
  "submerged_weight_term_kn": 4200,
  "buoyancy_uplift_kn": 2500,
  "buoyancy_loss_kn": 100,
  "buoyancy_term_kn": -2400,
  "contents_term_kn": 1178.9499999999996,
  "slip_ring_tension_kn": 2978.95,
  "f_wt": 1.05,
  "f_bt": 0.96,
  "fleet_angle_factor": 1.02,
  "tensioner_system_factor": 1.3333333333333333,
  "minimum_top_tension_kn": 4051.372,
  "minimum_top_tension_no_unit_lost_kn": 3376.143333333333,
  "efficiency_and_fleet_angle_kn": 397.19333333333316,
  "tensioners_lost_kn": 675.2286666666669,
  "minimum_top_tension_one_unit_lost_kn": 4051.372
}
```

The slip-ring tension is 4,200 - 2,400 + 1,178.95 = 2,978.95 kN. Losing one of six units at 90 % efficiency multiplies it by 6 / (0.9 x 5) = 1.3333, and the fleet-angle factor by 1.02, so the minimum top tension is 4,051.372 kN. Of that, 397.193 kN is the efficiency and fleet-angle allowance and 675.229 kN the allowance for the lost unit.
