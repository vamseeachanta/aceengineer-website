# `slack_tank_free_surface`

`slack_tank_free_surface` returns the loss of metacentric height (GM) to the free surface of each slack tank of a ship or barge, the total loss, the effective GM and the tanks ranked by loss. It is a port of digitalmodel `naval_architecture.free_surface_screen.slack_tank_free_surface_screen` (digitalmodel #9269, #9274 and #9282).

Each tank defaults to one compartment if `compartments` is omitted. For pressing up, emptying or adding a lengthwise bulkhead, `gm_regained_m` measures only the free-surface correction removed, holding solid GM and displacement fixed. Recalculate GM for the new loading condition. Emptying a low tank can reduce effective GM even when the correction disappears.

Prompt:

> A ship of 20,000 m³ displaced volume in sea water of 1.025 t/m³ has a solid GM of 1.00 m. One tank 20 m long and 16 m wide holds liquid of relative density 0.85 and is slack. Compare the GM loss with and without a centreline bulkhead.

Arguments:

```json
{
  "tanks": [
    {
      "name": "tank 1",
      "length_m": 20,
      "breadth_m": 16,
      "liquid_density_t_m3": 0.85,
      "fill_state": "slack"
    }
  ],
  "displaced_volume_m3": 20000,
  "water_density_t_m3": 1.025,
  "solid_gm_m": 1.0
}
```

Result:

```json
{
  "displacement_t": 20500.0,
  "solid_gm_m": 1.0,
  "total_gm_loss_m": 0.2830569105691057,
  "effective_gm_m": 0.7169430894308944,
  "gm_effective_positive": true,
  "tanks": [
    {
      "name": "tank 1",
      "length_m": 20.0,
      "breadth_m": 16.0,
      "liquid_density_t_m3": 0.85,
      "fill_state": "slack",
      "compartments": 1,
      "gm_loss_m": 0.2830569105691057,
      "options": {
        "pressed_full": {
          "gm_loss_m": 0.0,
          "gm_regained_m": 0.2830569105691057
        },
        "emptied": {
          "gm_loss_m": 0.0,
          "gm_regained_m": 0.2830569105691057
        },
        "one_more_lengthwise_bulkhead": {
          "compartments": 2,
          "arrangement": "the new bulkhead bisects one existing compartment",
          "gm_loss_m": 0.07076422764227643,
          "gm_regained_m": 0.2122926829268293
        }
      }
    }
  ],
  "ranking": [
    "tank 1"
  ]
}
```

At 20,500 t displacement the correction is 0.283 m and effective GM is 0.717 m. A centreline bulkhead reduces the correction by 0.212 m to 0.071 m. Pressing up or emptying removes the entire 0.283 m correction.

Hand check (digitalmodel #9269): I = 20 x 16^3 / 12 = 6,826.7 m4; loss = 0.85 x 6,826.7 / 20,500 = 0.283 m; effective GM = 1.00 - 0.283 = 0.717 m. With a centreline bulkhead, both halves slack: 0.283 / 4 = 0.071 m, effective GM 0.929 m.

Method: GM loss = sum(rho l b^3 / 12 / n^2) / displacement, USNA EN400 (Summer 2020) §4.8.3-4.8.3.1.

Large-angle mode: give `heel_deg` (between 0 and 90 degrees) and, for each slack tank, `height_m` and `fill_height_m`. Each slack tank then has `at_heel`: the heeling moment of the shifted liquid (t m), the reduction of GZ (m), and whether the heeled surface touches the tank top or uncovers the bottom. The result adds `heel_deg` and `total_gz_reduction_m`; empty and pressed-full tanks have `at_heel: null`. The engine is `free_surface_moment_at_heel`, which integrates the fixed liquid volume in the closed box (digitalmodel #9292, flags from the volume-conserving surface since #9293). For a wall-sided box whose surface reaches neither the top nor the bottom, the moment is rho l b^3 / 12 sin(phi) (1 + tan(phi)^2 / 2), checked by hand in the tests. A 16 m wide tank filled to 1 m in a 10 m high box at 50 degrees uncovers the bottom; its high side reaches sqrt(2 x 16 x 1 x tan 50) = 6.175 m, below the roof.

Limits: small heel angles for the loss of GM, wall-sided rectangular tanks, static liquid. Where the liquid touches the tank top or uncovers the bottom when heeled, the simple formula does not apply; the large-angle mode gives the moment at that one angle. The free-surface paragraph of the 2008 IS Code (IMO Res. MSC.267(85)) is Part B, 3.1, opened in the IMO copy of the resolution (annex pp. 38-39): 3.1.1 corrects GM and the GZ curve, 3.1.2 takes a tank filled to 98 % or more as nominally full, and 3.1.8 bases the GM correction on the inertia at 0° heel, as the tool does. The tool does not select the tanks to include (3.1.3 to 3.1.6) or apply the small-tank exemption of 3.1.12. The loss of GM is not a stability verdict.
