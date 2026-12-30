# `soft_string_torque_drag`

`soft_string_torque_drag` returns the hook load when pulling out, running in, rotating off bottom and rotating on bottom, and the surface torque, for a drill string, casing or landing string on a surveyed (minimum-curvature) well path. It is a port of digitalmodel `well.drilling.torque_drag.soft_string_torque_drag` (digitalmodel #9329, #9331 and #9337).

Prompt:

> A well is vertical to 500 m, reaches 45 deg inclination at azimuth 90 deg by 950 m and holds to 2,500 m; the casing shoe is at 1,200 m. From the bit up, the string is 200 m of 730 N/m pipe and 2,300 m of 284.7 N/m drill pipe, both 0.127 m OD with 0.1683 m tool joints, in 1,200 kg/m³ mud; friction 0.2 cased and 0.3 open hole. Give the hook loads and the surface torque, rotating on bottom with 100 kN and 5 kN.m at the bit.

Arguments:

```json
{
  "survey": [
    {
      "measured_depth_m": 0,
      "inclination_deg": 0,
      "azimuth_deg": 0
    },
    {
      "measured_depth_m": 500,
      "inclination_deg": 0,
      "azimuth_deg": 0
    },
    {
      "measured_depth_m": 950,
      "inclination_deg": 45,
      "azimuth_deg": 90
    },
    {
      "measured_depth_m": 2500,
      "inclination_deg": 45,
      "azimuth_deg": 90
    }
  ],
  "sections": [
    {
      "length_m": 200,
      "weight_in_air_n_per_m": 730,
      "od_m": 0.127,
      "tool_joint_od_m": 0.1683
    },
    {
      "length_m": 2300,
      "weight_in_air_n_per_m": 284.7,
      "od_m": 0.127,
      "tool_joint_od_m": 0.1683
    }
  ],
  "mud_density_kg_m3": 1200,
  "friction_cased": 0.2,
  "friction_open": 0.3,
  "casing_shoe_md_m": 1200,
  "bit_weight_kn": 100,
  "bit_torque_knm": 5
}
```

Result (digitalmodel main, the golden case):

```json
{
  "hook_load_pull_out_kn": 695.1976170306398,
  "hook_load_run_in_kn": 412.40034811057023,
  "hook_load_rotate_off_bottom_kn": 535.9854006675715,
  "hook_load_rotate_on_bottom_kn": 435.98540066757124,
  "surface_torque_off_bottom_knm": 11.789638952889327,
  "surface_torque_on_bottom_knm": 15.467813843892069,
  "buoyed_string_weight_kn": 678.3931847133758,
  "buoyancy_factor": 0.8471337579617835,
  "bit_depth_m": 2500.0,
  "element_count": 250
}
```

In round figures: hook load 695.2 kN pulling out, 412.4 kN running in, 536.0 kN rotating off bottom and 436.0 kN rotating with 100 kN on the bit; surface torque 11.79 kN.m off bottom and 15.47 kN.m on bottom. The buoyed string weight is 678.4 kN.

The hand checks for digitalmodel #9329 in `tests/js/mcp-tool-soft-string-torque-drag.test.js` assume zero weight and torque on the bit. In a vertical well every hook load equals the buoyed weight and the torque is zero. In a straight hole at 30 deg, 2,000 m of 284.7 N/m pipe in 1,200 kg/m3 mud (buoyed weight 482.358 kN) gives 482.358 x (cos 30 + 0.3 sin 30) = 490.088 kN pulling out, 482.358 x (cos 30 - 0.3 sin 30) = 345.381 kN running in, 482.358 cos 30 = 417.734 kN rotating, and 0.3 x 482.358 sin 30 x 0.08415 = 6.089 kN.m of torque.

Method: soft-string force balance element by element from the bit (Johancsik, Friesen and Dawson 1984, JPT 36(6), SPE-11380-PA): the wall force is the vector sum of the lateral buoyed weight and the tension times the change of direction; F_top = F_bottom + w_b dTVD +/- mu N; rotating, M_top = M_bottom + mu N r. Agreement of the sign of the tension term with the element convention printed in the paper is not checked (digitalmodel module notes).

Limits: soft string (no bending stiffness); no buckling check, so a string in compression is still treated as lying on the wall; no hydraulic drag, no block weight in the hook load; friction factors are the caller's. A survey interval dogleg over 179 deg is refused: add intermediate stations. A published worked example with its locator is not yet pinned (digitalmodel #9329).
