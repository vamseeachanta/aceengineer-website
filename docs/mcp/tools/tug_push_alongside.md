# `tug_push_alongside`

`tug_push_alongside` gives the push needed to hold a ship alongside in steady beam wind and current. The lateral loads are in drag form, F = 1/2 rho V^2 A_L C_y, and the yaw moment about midships is M = 1/2 rho V^2 A_L L C_n, positive bow away from the tugs, for the wind on the windage area and the current on the underwater lateral area. Two-support statics share the load between a forward and an aft tug position x (from midships, forward positive): F_fwd = (M - F x_aft) / (x_fwd - x_aft) and F_aft = F - F_fwd. The push capacity per tug is the push fraction times the bollard pull (1 tf = 9.80665 kN), and the tugs needed are the push divided by that capacity, rounded up. With a fleet given at both positions, the tool also gives the limiting wind speed, at which the governing position uses the whole capacity of its tugs, and a pass or fail per position. A negative share is a pull: the position is marked not established and a warning is given, because pulling tugs are outside the screen. It is a port of digitalmodel `tug.push_alongside.tug_push_alongside`, the first slice of digitalmodel issue 7718. The force and yaw coefficients and the push fraction are inputs: their values from ROM 3.1 or published coefficient papers, the spread between sources, and published push fractions for ASD and conventional tugs with their reductions in waves and with speed are not established. Air density is 1.222 kg/m^3 (IMO Resolution A.649(16), MODU Code 1989, 3.2.3), as in the digitalmodel required_bollard_pull engine, and water density 1025 kg/m^3, the engine defaults; the tool takes no density input. The website tool bollard_pull_required uses 1.220 kg/m^3, so for the same wind and area its wind force is 1.220/1.222 of this one. digitalmodel attributes the air density to DNV-OS-C301 (April 2011) Ch. 2 Sec. 1 B101; that clause is assumed, not verified. The inputs below are invented.

Prompt:

> A 200 m ship with 3000 square metres of lateral windage (force coefficient 0.9, yaw moment coefficient 0.05) and 2000 square metres of underwater lateral area (force coefficient 0.6, yaw moment coefficient 0) is held alongside in 20 m/s beam wind and 0.5 m/s beam current by pushing tugs 60 m forward and 60 m aft of midships. Each tug has 50 tf bollard pull and pushes at 0.8 of it. How much push is needed at each position, and how many tugs?

Arguments:

```json
{
  "length_m": 200,
  "wind_m_s": 20,
  "wind_area_m2": 3000,
  "wind_cy": 0.9,
  "wind_cn": 0.05,
  "cur_m_s": 0.5,
  "cur_area_m2": 2000,
  "cur_cy": 0.6,
  "cur_cn": 0,
  "fwd_m": 60,
  "aft_m": 60,
  "bollard_tf": 50,
  "push_frac": 0.8
}
```

Result:

```json
{
  "lateral_force_kn": 813.63,
  "yaw_moment_kn_m": 7332,
  "wind_force_kn": 659.88,
  "current_force_kn": 153.75,
  "push_capacity_per_tug_tf": 40,
  "push_required_forward_tf": 47.71405117955673,
  "tugs_needed_forward": 2,
  "utilisation_forward": 0.5964256397444592,
  "status_forward": "sized",
  "push_required_aft_tf": 35.25311905696645,
  "tugs_needed_aft": 1,
  "utilisation_aft": 0.8813279764241612,
  "status_aft": "sized",
  "tugs_needed_total": 3,
  "limiting_wind_speed_m_s": null
}
```

The wind gives 659.880 kN and the current 153.750 kN of lateral force, 813.630 kN in all, with a yaw moment of 7332 kN m about midships. The forward position needs 47.714 tf of push and the aft position 35.253 tf. At 40 tf of push per tug that is 2 tugs forward and 1 aft, 3 in all. No fleet is given, so no limiting wind speed is computed. The coefficients are invented inputs, not published values.
