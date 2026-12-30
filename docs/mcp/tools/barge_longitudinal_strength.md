# `barge_longitudinal_strength`

The four-hold barge reaches **274.3 tf·m in sagging at 13.71 m from aft**. Its largest shear is **−40 tf at 8 m**. The illustrative section gives 6.12 MPa at both fibres and uses 61.2% of the fictitious allowable.

## Scope and inputs

Supply the actual span, full breadth and depth to the deck in metres. List the effective longitudinal plates and stiffeners across the whole section in `section_elements`. Give each net area, centroid above baseline and own second moment about its horizontal centroidal axis. Omitting `i_self_m4` treats the element as a lumped area. Include it for deep webs and sides.

Each uniform strip starts where the previous one ends, beginning at zero aft and ending at `length_m`. Give both weight and buoyancy in t/m, including explicit zeros. Weight minus buoyancy integrates to shear, then to moment. The tool refuses an end shear above 1e-9 times total weight or an end moment above 1e-9 times weight times span, in absolute value. It reports both differences without adjusting the loading.

Supply `allowable_stress_mpa` and `rule_edition` from your own basis. The tool divides the larger absolute bending stress by that allowable. It applies no class-rule factors. Verify the effective section at the peak. Dynamic and slamming loads, local stresses, shear stress and buckling need separate checks.

## Worked example

[Barrass and Derrett, *Ship Stability for Masters and Mates*, sixth edition](https://www.sciencedirect.com/science/book/9780750667845), Fig. 51.3, pp. 439–441, supplies the 32 m barge and loading. Its 352 t lightship adds 11 t/m to the cargo in each hold. The breadth, depth, section and allowable below are invented for this check.

> Find the signed peak shear and moment in still water for the 32 m barge, breadth 12 m and depth 4 m, using the strips and section below. For this example only, use a fictitious 10 MPa allowable from Fictitious test basis, revision A.

```json
{
  "length_m": 32,
  "barge_breadth_m": 12,
  "barge_depth_m": 4,
  "section_elements": [
    {"name": "bottom", "z_m": 0, "area_m2": 0.1},
    {"name": "deck", "z_m": 4, "area_m2": 0.1},
    {"name": "sides", "z_m": 2, "area_m2": 0.06, "i_self_m4": 0.08}
  ],
  "strips": [
    {"x_end_m": 8, "weight_t_per_m": 33, "buoyancy_t_per_m": 38},
    {"x_end_m": 16, "weight_t_per_m": 45, "buoyancy_t_per_m": 38},
    {"x_end_m": 24, "weight_t_per_m": 39, "buoyancy_t_per_m": 38},
    {"x_end_m": 32, "weight_t_per_m": 35, "buoyancy_t_per_m": 38}
  ],
  "allowable_stress_mpa": 10,
  "rule_edition": "Fictitious test basis, revision A"
}
```

The sign convention reverses the plotted signs in Fig. 51.3. Positive moment is hogging. Shear rises from −40 tf at 8 m to zero at 8 + 40/7 m. The area under the shear curve there is −160 − 40²/14 = −274.286 tf·m. Each section modulus is 0.88/2 = 0.44 m³. With 9.81 kN per tonne-force, the stress magnitude is 274.286 × 9.81 / (1000 × 0.44) MPa.

```json
{
  "area_m2": 0.26,
  "neutral_axis_m": 2,
  "inertia_m4": 0.88,
  "sm_deck_m3": 0.44,
  "sm_keel_m3": 0.44,
  "displacement_t": 1216,
  "max_shear_t": -40,
  "x_max_shear_m": 8,
  "max_bending_moment_t_m": -274.2857142857143,
  "x_max_bending_moment_m": 13.714285714285715,
  "deck_stress_mpa": 6.1153246753246755,
  "bottom_stress_mpa": 6.1153246753246755,
  "utilisation": 0.6115324675324676
}
```

Warning: Still water only. Wave loads are outside this screen.
Warning: Check the effective section at the peak moment. A smaller local modulus increases stress.
Warning: Without youngs_modulus_gpa, midship deflection is not computed.

## Continual improvement

With `youngs_modulus_gpa`, the tool also returns the midship deflection from the chord through the two ends (Euler-Bernoulli bending, one second moment along the length, hogging upward positive), ported from `hull_girder_deflection` (digitalmodel #9490). The three-strip 100 m sagging barge matches the moment-area hand check of -6 640 625/3 t·m³ / EI. `max_deflection_m` is the largest magnitude along the whole length: the tool searches the stations and every point inside a segment where the curve is parallel to the end chord, as digitalmodel #9500 does, so the result does not depend on where the stations fall. For the website #815 review barge (E = 200 GPa, I = 1 m⁴) it is 0.054451 m at 39.586 m; station sampling gave 0.051571 m at 50 m. With `wave_case` (`still`, `hogging` or `sagging`) and `water_density_t_m3`, the strips give weight only and the tool solves the buoyancy of a wall-sided box of `barge_breadth_m`, ported from `box_barge_wave_bending` (digitalmodel #9495, #9497). Hogging puts a cosine crest of your `wave_height_m` amidships, sagging a trough; `wave_length_m` is yours too, often the barge length. Mean draft and trim balance the weight in force and moment on 400 stations per strip. The tool refuses a waterline that uncovers the bottom or reaches the deck edge, checked at the ends and at every stationary point of the waterline, and a wave shorter than 20 stations. No rule wave height is built in, and the Smith correction is not applied. A uniform 100 m × 20 m barge of 82 t/m on a 5 m wave of hull length gives 25 962.5 tf·m hogging at 50 m; the closed form ρBHL²/(4π²) gives 25 963.5 tf·m, a difference of 4e-5 from the trapezoidal rule. Wave cases should be checked against an independent published worked example when one is found.
