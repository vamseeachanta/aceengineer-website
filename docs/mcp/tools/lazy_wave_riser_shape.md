# `lazy_wave_riser_shape`

`lazy_wave_riser_shape` returns the static sag and hog bend radii and the forces and tension at hang-off for a steel lazy-wave riser in still water. It also gives the arc length, horizontal reach and vertical span of each of five catenary segments.

Supply six finite numbers. The departure angle from vertical must be strictly between 0° and 90°. Measure all three elevations from the seabed. For a submerged hang-off, subtract its depth below the surface from the water depth to get the hang-off height. Enter the bare submerged weight `w` and the net uplift `|w_b|` as positive magnitudes up to 50,000 N/m each.

The elevations must satisfy `0 < sag_bend_above_seabed_m < hog_bend_above_seabed_m < hangoff_to_seabed_m ≤ 4000`. The tool refuses a hog bend level with or above the hang-off. This limit is stricter than digitalmodel at `83ae3275` because the tool has no hang-off depth input to check whether the crest stays submerged.

All five segments share the horizontal force `H = w a`. The radius at each vertex is `r = H / |w_i|`, where `w_i` is the local submerged weight per metre including buoyancy. The sag radius is `a = H / w` and the hog radius is `H / |w_b|`. The weight ratio determines how the vertical spans split so the riser reaches the seabed.

For a segment with vertical span `d`, check the arc length with `S = √(d(d + 2r))`. Both buoyed segments use the hog radius. The three bare segments use the sag radius.

The tool ports digitalmodel `marine_ops.marine_analysis.catenary.lazy_wave.LazyWaveSolver.solve`. It assumes a perfectly flexible, inextensible line with no bending stiffness or axial stretch. It ignores current, vessel offset and dynamics. The last segment ends at touchdown. The model excludes soil contact and the line lying on the seabed.

Prompt:

> A steel lazy-wave riser leaves the vessel at 10 degrees from vertical, 1,500 m above the seabed, with the sag bend at 300 m and the hog bend at 500 m above the seabed. The bare pipe weighs 1,000 N/m and the buoyed section has a net uplift of 500 N/m. What are the bend radii and the top tension?

Arguments:

```json
{
  "hangoff_angle_deg": 10,
  "hangoff_to_seabed_m": 1500,
  "sag_bend_above_seabed_m": 300,
  "hog_bend_above_seabed_m": 500,
  "bare_weight_n_m": 1000,
  "buoyed_net_uplift_n_m": 500
}
```

Result:

```json
{
  "sag_bend_radius_m": 252.16597527672383,
  "hog_bend_radius_m": 504.33195055344765,
  "hangoff_to_buoyancy_arc_m": 1625.2108832251695,
  "hangoff_to_buoyancy_horizontal_m": 793.8849482179421,
  "buoyed_length_m": 1059.0422789664922,
  "buoyed_horizontal_m": 910.9866366837408,
  "touchdown_arc_m": 334.41456737112844,
  "touchdown_horizontal_m": 275.9467322732621,
  "total_arc_length_m": 3018.6677295627896,
  "total_horizontal_distance_m": 1980.8183171749452,
  "horizontal_force_n": 252165.97527672382,
  "vertical_force_n": 1430104.3111130518,
  "top_tension_n": 1452165.9752767235,
  "vertical_closure_error_m": 0,
  "segments": [
    {
      "segment": "hangoff_to_sag_bend",
      "arc_length_m": 1430.1043111130518,
      "horizontal_distance_m": 614.3383621493338,
      "vertical_distance_m": 1200,
      "bend_radius_m": 252.16597527672383,
      "weight_n_m": 1000
    },
    {
      "segment": "sag_bend_to_buoyancy_start",
      "arc_length_m": 195.10657211211765,
      "horizontal_distance_m": 179.5465860686083,
      "vertical_distance_m": 66.66666666666667,
      "bend_radius_m": 252.16597527672383,
      "weight_n_m": 1000
    },
    {
      "segment": "buoyancy_start_to_hog_bend",
      "arc_length_m": 390.2131442242353,
      "horizontal_distance_m": 359.0931721372166,
      "vertical_distance_m": 133.33333333333334,
      "bend_radius_m": 504.33195055344765,
      "weight_n_m": -500
    },
    {
      "segment": "hog_bend_to_buoyancy_end",
      "arc_length_m": 668.8291347422569,
      "horizontal_distance_m": 551.8934645465242,
      "vertical_distance_m": 333.3333333333333,
      "bend_radius_m": 504.33195055344765,
      "weight_n_m": -500
    },
    {
      "segment": "buoyancy_end_to_touchdown",
      "arc_length_m": 334.41456737112844,
      "horizontal_distance_m": 275.9467322732621,
      "vertical_distance_m": 166.66666666666666,
      "bend_radius_m": 252.16597527672383,
      "weight_n_m": 1000
    }
  ]
}
```

Warning: static catenary screen: dynamic tension, vessel offset, current and bending stiffness are not included

The first segment starts at 80° from horizontal and drops `d1 = 1,200 m` to the sag bend. This gives `a = 1,200 cos 80° / (1 − cos 80°) ≈ 252.166 m` and `H ≈ 252,166 N`. At the hog bend, `H / |w_b| ≈ 252,166 / 500 = 504.332 m`.

Only the first arc, from hang-off to the sag bend, enters the vertical force at hang-off. Its length is `S1 = √(d1 (d1 + 2a)) ≈ 1,430.104 m`. The top tension is `T = hypot(w a, w S1) = w (a + d1) ≈ 1,452,166 N`.

The report uses `S_pre` and `X_pre` for the combined arc length and horizontal reach from hang-off to the start of buoyancy. Both include the second segment from the sag bend to the first buoyancy module. Here they are 1,625.211 m and 793.885 m respectively.

## Continual improvement

Compare this closed-form check with a published example that gives both bend radii and the static hang-off tension for the same inputs.
