# `mudmat_vhm_capacity`

`mudmat_vhm_capacity` returns the unfactored bearing and sliding utilisations of a rectangular mudmat under vertical load, horizontal load along B and moments about both axes, ported from digitalmodel `geotechnical.mudmat_vhm.evaluate_case` (#7319). It is the sibling of `mudmat_bearing_capacity`, which keeps its one-axis inputs.

- Give exactly one of `undrained_shear_strength_kpa` (undrained clay) or `friction_angle_deg` (drained sand). With `su_gradient_kpa_per_m`, the clay strength is su = undrained_shear_strength_kpa + gradient × z below the mudline and the capacity is the API RP 2GEO form for a skirted base (F after Davis and Booker 1973, κ B'/su_base within [0, 10]). Without a gradient, the tool uses digitalmodel's uniform-soil factors and requires `submerged_unit_weight_kn_m3`.
- For uniform clay, digitalmodel multiplies the shape, depth and inclination factors (sc dc ic). Brinch Hansen (1970) gives additive corrections for undrained clay at zero friction angle in [DGI Bulletin 28, p. 6, Eq. (7)](https://en.geo.dk/media/1431/geodgibulletinno28.pdf#page=6).
- Effective area: Reduce both sides to b = B − 2|moment_knm|/V and l = L − 2|moment_other_axis_knm|/V. Bearing factors and the gradient limit use the shorter side B' = min(b, l) and longer side L' = max(b, l). An eccentricity outside the base gives `governing_check` "overturning" and no utilisation.
- Skirts: `skirt_side_resistance: true` adds ΔH = K_ru su_ave D L (undrained, K_ru 4) or 0.5 (Kp − 1/Kp) γ' D² L (drained) to sliding, with the skirt tip at `embedment_depth_m`. The base carries Hbase = max(H − ΔH, 0). For clay with a strength gradient, the base sliding limit is Hbase ≤ A' su_base.
- The reported capacities, utilisations and `governing_check` use the applied loads. To get a status, supply `resistance_factors` with `bearing` (γ_b) and `sliding` (γ_s) each at least 1 and a nonblank `source` of up to 200 characters. No factor is built in.
- For `bearing_utilisation_factored`, the tool divides γ_b V by the vertical capacity recalculated at γ_s H. It keeps V and both moments unchanged in the capacity calculation and uses max(γ_s H − ΔH, 0) at the base. The field `vertical_capacity_kn` still gives the capacity at H. The `sliding_utilisation_factored` is γ_s H divided by the total sliding resistance. Both checks must be at or below 1 for `factored_pass_fail` to pass. Overturning or zero vertical capacity fails the check and gives a null factored bearing utilisation.

Held at the digitalmodel defaults: K_ru 4, roughness 0.67, effective cohesion 0 and interface friction equal to φ. The DNV-RP-C212 and API RP 2GEO clauses are not established.

Prompt:

> A 6 m by 10 m mudmat at 0 m embedment on clay with 5 kPa at the mudline rising 1.5 kPa/m carries 800 kN vertical, 120 kN horizontal, 300 kNm about one axis and 200 kNm about the other. What are the bearing and sliding utilisations?

Arguments:

```json
{
  "width_b_m": 6,
  "length_l_m": 10,
  "embedment_depth_m": 0,
  "undrained_shear_strength_kpa": 5,
  "su_gradient_kpa_per_m": 1.5,
  "vertical_load_kn": 800,
  "horizontal_load_kn": 120,
  "moment_knm": 300,
  "moment_other_axis_knm": 200
}
```

Result:

```json
{
  "bearing_utilisation": 0.5385783790248201,
  "sliding_utilisation": 0.48120300751879697,
  "governing_check": "bearing",
  "vertical_capacity_kn": 1485.3919710786095,
  "sliding_capacity_kn": 249.375,
  "skirt_resistance_kn": 0,
  "eccentricity_ratio_b": 0.0625,
  "eccentricity_ratio_l": 0.025
}
```

## Continual improvement

Check the remaining bearing factors against their original publications and record the equation numbers.
