# `spudcan_punch_through`

`spudcan_punch_through` screens a jack-up spudcan on one sand layer over clay for punch-through. It solves the peak sand pressure of Hu et al. (2015) equations 4-12 at the bearing-plane depth 0.12 H and the clay pressure below the interface from equations 13-14, multiplies each by the bearing area, and flags punch-through when the resistance falls after the peak and the preload reaches it. It returns the static depths where the clay carries the peak and the preload again, and the load-penetration curve. The sand-over-clay calibration requires 0.16 <= H/D <= 1.0. The critical-state friction angle (31 degrees), the natural log of the crushing strength (10) and the base cone angle (13 degrees) are the illustrative values held by digitalmodel; they are not inputs and are stated in the result. No safety factor is applied, and a false flag is not an installation acceptance. The inputs below are the Hossain et al. (2019) Site 3 field case as catalogued in digitalmodel.

Prompt:

> A jack-up spudcan of 12.1 m equivalent diameter and 114.7 square metres bearing area is preloaded to 35,600 kN. It sits on 4.9 m of sand with a relative density of 0.637 and a submerged unit weight of 9.4 kN per cubic metre, over clay with an undrained shear strength of 22.13 kPa at the interface rising 0.93 kPa per metre and a submerged unit weight of 7.3 kN per cubic metre. Give the peak and interface reactions and say whether punch-through is flagged.

Arguments:

```json
{
  "spudcan_diameter_m": 12.1,
  "spudcan_area_m2": 114.7,
  "sand_thickness_m": 4.9,
  "interface_su_kpa": 22.13,
  "clay_gradient_kpa_m": 0.93,
  "sand_weight_kn_m3": 9.4,
  "clay_weight_kn_m3": 7.3,
  "relative_density": 0.637,
  "preload_kn": 35600
}
```

Result:

```json
{
  "peak_load_kn": 46460.502562083355,
  "peak_depth_m": 0.588,
  "peak_pressure_kpa": 405.06105110796295,
  "interface_load_kn": 41651.82432727273,
  "interface_depth_m": 4.9,
  "interface_pressure_kpa": 363.1370909090909,
  "post_peak_drop_kn": 4808.678234810628,
  "capacity_drop": true,
  "preload_kn": 35600,
  "preload_utilisation_of_peak": 0.7662422495845608,
  "preload_reaches_peak": false,
  "punch_through_flag": false,
  "peak_recovery_depth_m": 7.914436462317173,
  "preload_equilibrium_depth_m": 0.4505504427557218,
  "critical_state_friction_deg": 31,
  "log_crushing_strength_kpa": 10,
  "base_cone_angle_deg": 13,
  "curve": [
    {
      "bearing_depth_m": 0,
      "pressure_kpa": 0,
      "reaction_kn": 0,
      "curve_branch": "illustrative_mobilization"
    },
    {
      "bearing_depth_m": 0.588,
      "pressure_kpa": 405.06105110796295,
      "reaction_kn": 46460.502562083355,
      "curve_branch": "peak"
    },
    {
      "bearing_depth_m": 4.9,
      "pressure_kpa": 363.1370909090909,
      "reaction_kn": 41651.82432727273,
      "curve_branch": "clay"
    }
  ]
}
```

Warning: The resistance falls after the peak. The preload stays below the peak, but input uncertainty can still lead to punch-through.

The peak sand reaction is 405.061 kPa x 114.7 m² = 46,460.503 kN at 0.12 x 4.9 = 0.588 m. At the interface the clay pressure is (11 x 4.9 / 12.1 + 10.5) x 22.13 + 0.9 x 4.9 x 7.3 = 363.137 kPa, or 41,651.824 kN, so the resistance falls by 4,808.678 kN after the peak. The preload of 35,600 kN is 0.766 of the peak, so punch-through is not flagged; the static equilibrium depth is 0.451 m on the illustrative mobilisation line.
