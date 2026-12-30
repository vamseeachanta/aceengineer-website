# `package_thermal_resistance_stack`

`package_thermal_resistance_stack` checks the die-to-ambient temperature budget of a chip package. Each layer, listed from the junction outward, is a plane wall with R = t / (k A) in series (Fundamentals of Heat and Mass Transfer, 7th ed., chapter 3). Layers marked `junction_to_case` (the default) sum to theta-JC; layers marked `case_to_sink` and the sink sum to theta-CA; theta-JA = theta-JC + theta-CA and Tj = T_ambient + P theta-JA. The sink is a stated resistance (`sink_rth_k_w`) or a convection coefficient on an area (`sink_h_w_m2k` with `sink_area_mm2`, R = 1 / (h A)). The result gives the junction temperature against the caller's limit, the resistance, share and temperature rise of each layer and of the sink, and the largest resistance. It is a port of digitalmodel `thermal.package_thermal.package_thermal_resistance_stack`, part of digitalmodel issue 8060. With `include_spreading` set to true, each layer wider than the one below it adds the average spreading resistance of Lee, Song, Au and Moran (1995) for a centred circular-equivalent source, with the plane-wall sum of the later layers and the sink as the film on its far face; equal areas add nothing and a narrower layer is refused. Not established: spreading resistance when `include_spreading` is false (the default), spreading from an off-centre source, contact resistance at an interface unless it is given as a layer, and equivalence with JEDEC JESD51 test-board values (the names theta-JC and theta-JA follow the JESD51 series; the JESD51 clause for each definition is not established). The inputs below are a synthetic stack chosen for hand arithmetic.

Prompt:

> A 100 W die (0.5 mm, k 100 W/(m K), 100 square mm) sits under a 0.05 mm TIM of k 5 W/(m K) on the same area, with a 0.5 K/W sink at 25 degC ambient. What is the junction temperature against a 105 degC limit?

Arguments:

```json
{
  "die_power_w": 100,
  "layer_stack": [
    {
      "name": "die",
      "thickness_mm": 0.5,
      "conductivity_w_mk": 100,
      "area_mm2": 100
    },
    {
      "name": "TIM",
      "thickness_mm": 0.05,
      "conductivity_w_mk": 5,
      "area_mm2": 100
    }
  ],
  "sink_rth_k_w": 0.5,
  "ambient_temp_c": 25,
  "tj_limit_c": 105
}
```

Result:

```json
{
  "die_power_w": 100,
  "ambient_temp_c": 25,
  "theta_jc_k_w": 0.15000000000000002,
  "theta_ca_k_w": 0.5,
  "theta_ja_k_w": 0.65,
  "junction_temp_c": 90,
  "tj_limit_c": 105,
  "margin_k": 15,
  "status": "within limit",
  "layers": [
    {
      "name": "die",
      "segment": "junction_to_case",
      "thickness_mm": 0.5,
      "conductivity_w_mk": 100,
      "area_mm2": 100,
      "resistance_k_w": 0.05000000000000001,
      "fraction_of_theta_ja": 0.07692307692307694,
      "temperature_rise_k": 5.000000000000001
    },
    {
      "name": "TIM",
      "segment": "junction_to_case",
      "thickness_mm": 0.05,
      "conductivity_w_mk": 5,
      "area_mm2": 100,
      "resistance_k_w": 0.1,
      "fraction_of_theta_ja": 0.15384615384615385,
      "temperature_rise_k": 10
    }
  ],
  "sink": {
    "name": "sink to ambient",
    "resistance_k_w": 0.5,
    "basis": "stated sink-to-ambient resistance",
    "fraction_of_theta_ja": 0.7692307692307692,
    "temperature_rise_k": 50
  },
  "dominant": {
    "name": "sink to ambient",
    "resistance_k_w": 0.5,
    "fraction_of_theta_ja": 0.7692307692307692
  },
  "not_established": [
    "spreading resistance",
    "JESD51 test-board equivalence",
    "contact resistance at interfaces unless given as a layer"
  ]
}
```

Warning: one-dimensional conduction: spreading resistance is not established (a layer wider than the one below it spreads heat; set include_spreading to add it)

The die is 0.0005 m / (100 W/(m K) x 0.0001 square m) = 0.05 K/W and the TIM 0.00005 m / (5 W/(m K) x 0.0001 square m) = 0.1 K/W, so theta-JC is 0.15 K/W. With the 0.5 K/W sink, theta-JA is 0.65 K/W and the junction runs at 25 + 100 x 0.65 = 90 degC, 15 K inside the 105 degC limit. The sink carries 0.5 / 0.65 = 77 % of theta-JA and is the largest resistance.
