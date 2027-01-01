# `lazy_wave_riser_shape`

`lazy_wave_riser_shape` returns the static shape of a steel lazy-wave riser in still water: the sag and hog bend radii, the arc length, horizontal reach and vertical span of each of five catenary segments, and the horizontal force, vertical force and tension at hang-off. Supply the departure angle from vertical at hang-off, the vertical distance from hang-off to the seabed, the sag and hog bend elevations above the seabed, the submerged weight of the bare riser (positive) and the net uplift over the buoyed length (positive, the magnitude of the engine's negative buoyed weight). All segments share one horizontal force H = w a, so the buoyed segments have bend radius a w / |w_b|, and the spans split by the weight ratio so that the riser lands on the seabed exactly. The line is perfectly flexible and static: bending stiffness, current, vessel offset and dynamics are not included, and the touchdown point is the vertex of the last segment with no seabed contact. It is a port of digitalmodel `marine_ops.marine_analysis.catenary.lazy_wave.LazyWaveSolver.solve`.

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

The hang-off segment descends 1,200 m to the sag bend at 80 degrees from horizontal, so a = 1,200 cos 80 / (1 - cos 80) = 252.166 m and H = 1,000 x 252.166 = 252,166 N. The top tension is w (a + d1) = 1,000 x 1,452.166 = 1,452,166 N. The values are a static screen, not a dynamic riser analysis.
