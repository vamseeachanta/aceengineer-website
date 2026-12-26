# `mudmat_vhm_capacity`

`mudmat_vhm_capacity` returns the unfactored bearing and sliding utilisations of a rectangular mudmat under vertical load, horizontal load along B and moments about both axes, ported from digitalmodel `geotechnical.mudmat_vhm.evaluate_case` (#7319). It is the sibling of `mudmat_bearing_capacity`, which keeps its one-axis inputs. With caller resistance factors, the factored bearing utilisation is gamma_b V / V_ult(V, gamma_s H, M), taken under the factored horizontal load, and the factored sliding utilisation is gamma_s H / H_slide (digitalmodel #8096). On undrained clay, an optional `torsion_knm` adds `torsion_sliding_utilisation`, the base-interface sliding check under H and torsion of Dunne (2016, Proc. 25th EYGEC, Sec. 3.1, Eqs. (1)-(5)). The check uses B' x L' with su at base level, is unfactored, and does not count skirt side resistance. It governs when it is the largest utilisation, and above 1 it fails the factored status (digitalmodel #8105). Torsion on drained sand is refused, and the reduction of bearing capacity by torsion is not established.

- Soil: give exactly one of `undrained_shear_strength_kpa` (undrained clay) or `friction_angle_deg` (drained sand). With `su_gradient_kpa_per_m`, the clay strength is su = undrained_shear_strength_kpa + gradient × z below the mudline and the capacity is the API RP 2GEO form for a skirted base (F after Davis and Booker 1973, κ B'/su_base within [0, 10]); otherwise Brinch Hansen (1970). `submerged_unit_weight_kn_m3` is needed unless a gradient is given.
- Effective area: B' = B − 2|moment_knm|/V and L' = L − 2|moment_other_axis_knm|/V. An eccentricity outside the base gives `governing_check` "overturning" and no utilisation.
- Skirts: `skirt_side_resistance: true` adds ΔH = K_ru su_ave D L (undrained, K_ru 4) or 0.5 (Kp − 1/Kp) γ' D² L (drained) to sliding, with the skirt tip at `embedment_depth_m`.
- `resistance_factors` {bearing, sliding, source} from your own code edition multiply the utilisations and give `factored_pass_fail`. No factor is built in, and without them no status is given.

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
