# `wind_assist_thrust_and_heel`

`wind_assist_thrust_and_heel` gives the thrust, side force and heeling moment of a rotor sail or wing sail at every row of the user's lift and drag table. It names the setting with the most thrust and the setting with the worst heeling moment. With displacement and GM it also gives the small-angle heel. It is a port of digitalmodel `wind_propulsion.thrust_heel.thrust_and_heel_screen`. It is a screening check, not a sail design, a route performance prediction or a stability approval.

| Input | Unit | Meaning |
|---|---|---|
| `rig_type` | - | `rotor_sail` (setting is the spin ratio) or `wing_sail` (setting is the wing angle) |
| `area_m2`, `count` | m², - | Area per unit (wing sail area, rotor height x diameter) and number of identical units |
| `heel_lever_m` | m | Height of the side force above the heel reference |
| `table` | - | Two to 40 rows of `setting`, `cl`, `cd` and, for a rotor, `cp` on every row or none; settings strictly increasing |
| `table_source`, `table_locator` | - | Where the table is printed; the tool holds no coefficients |
| `ship_speed_mps` | m/s | Ship speed, used to form the apparent wind from a true wind |
| `wind_reference` | - | `apparent`, `true_at_rig` or `true_10m` |
| `wind_speed_mps`, `wind_angle_deg` | m/s, deg | Wind speed and angle from the bow; above 180 deg the wind is from port |
| `z_ref_m` | m | Rig reference height, needed with `true_10m` |
| `rho` | kg/m³ | Air density, 1.225 if not given (MEPC.1/Circ.896 2.4.3.1.6.2) |
| `displacement_t`, `gm_m` | t, m | Given together for the small-angle heel |

Method, as in digitalmodel `wind_propulsion.aero.sail_forces`: q = 0.5 ρ AWS², L = q A CL, D = q A CD with A = area x count; thrust X = L sin(AWA) - D cos(AWA); side force Y = s (L cos(AWA) + D sin(AWA)), with s = -1 for a wind from port; heeling moment M = Y x heel lever; rotor drive power P = CP q AWS A. A true wind is first raised from 10 m to `z_ref_m` by V (min(z, 300 m)/10)^(1/9) (Circ.896 2.4.3.1.3, `true_10m` only) and then summed with the ship speed into the apparent wind. The heel is asin(M / (Δ g GM)) with g = 9.80665 m/s²; where |M| reaches Δ g GM, `heel_deg` is null and a warning says so.

The table is searched at its rows only: no interpolation between settings and no extrapolation. `best_thrust` is the row with the largest X and `worst_heel` the row with the largest |M|, the first row on a tie. Sail interaction, hull windage, wind gradient over the sail and heel or leeway corrections are excluded. The Circ.896 clause numbers are marked "to verify" in digitalmodel, so the reply carries no citations. No published CL/CD worked case is pinned: Li et al. (2021) give CT against spin ratio, not CL and CD.

Prompt:

> Two rotor sails of 250 m² projected area each stand in a 10 m/s apparent wind at 90 deg from the bow, with the ship speed entered as 0 m/s and the side force 15 m above the heel reference. A made-up table gives CL 2, 8 and 7 and CD 0.5, 2 and 6 at spin ratios 1, 2 and 3. Which spin ratio gives the most thrust, and which the worst heeling moment?

Arguments:

```json
{
  "rig_type": "rotor_sail",
  "area_m2": 250,
  "count": 2,
  "heel_lever_m": 15,
  "table": [
    {
      "setting": 1,
      "cl": 2,
      "cd": 0.5
    },
    {
      "setting": 2,
      "cl": 8,
      "cd": 2
    },
    {
      "setting": 3,
      "cl": 7,
      "cd": 6
    }
  ],
  "table_source": "hand-calculation table (made up)",
  "table_locator": "tool example",
  "ship_speed_mps": 0,
  "wind_reference": "apparent",
  "wind_speed_mps": 10,
  "wind_angle_deg": 90
}
```

Result:

```json
{
  "rig_type": "rotor_sail",
  "setting_name": "spin_ratio",
  "total_area_m2": 500,
  "aws_mps": 10,
  "awa_deg": 90,
  "rows": [
    {
      "setting": 1,
      "cl": 2,
      "cd": 0.5,
      "thrust_n": 61250.00000000001,
      "side_force_n": 15312.500000000005,
      "heel_moment_nm": 229687.5000000001
    },
    {
      "setting": 2,
      "cl": 8,
      "cd": 2,
      "thrust_n": 245000.00000000003,
      "side_force_n": 61250.00000000002,
      "heel_moment_nm": 918750.0000000003
    },
    {
      "setting": 3,
      "cl": 7,
      "cd": 6,
      "thrust_n": 214375.00000000003,
      "side_force_n": 183750.00000000003,
      "heel_moment_nm": 2756250.0000000005
    }
  ],
  "best_thrust": {
    "setting": 2,
    "cl": 8,
    "cd": 2,
    "thrust_n": 245000.00000000003,
    "side_force_n": 61250.00000000002,
    "heel_moment_nm": 918750.0000000003
  },
  "worst_heel": {
    "setting": 3,
    "cl": 7,
    "cd": 6,
    "thrust_n": 214375.00000000003,
    "side_force_n": 183750.00000000003,
    "heel_moment_nm": 2756250.0000000005
  },
  "same_setting": false,
  "table_source": "hand-calculation table (made up), tool example [to verify]"
}
```

Hand check: q A = 0.5 x 1.225 x 10² x 500 = 30,625 N. In a beam wind X = L and Y = D, so spin ratio 2 gives the most thrust, 8 x 30,625 = 245,000 N, and spin ratio 3 the worst heel, 6 x 30,625 x 15 = 2,756,250 N m.
