# `suction_caisson_installation`

`suction_caisson_installation` compares required and allowable underpressure at a single depth in clay. Check intermediate depths separately. The plain skirt calculation uses digitalmodel `geotechnical.suction_caisson_installation.suction_caisson_installation`. With `stiffeners` it uses the same module’s `stiffened_caisson_installation` for inside rings (digitalmodel #8264, part of #7318).

The tool treats the attribution of the digitalmodel calculation to DNV-RP-E303 (October 2005) Appendix A as assumed. [DNV](https://www.dnv.com/energy/standards-guidelines/dnv-rp-e303-geotechnical-design-and-installation-of-suction-anchors-in-clay/) lists April 2017, amended October 2021.

The model combines shear on both skirt walls with bearing on the rim. It divides the resistance less submerged weight by the inside plan area to obtain the required underpressure. The allowable pressure uses two thirds of the tip strength with a heave factor of 6.2 to 9, plus the inside wall shear per unit plan area. The model allocates half the volume displaced during self-weight penetration to the plug and all subsequent displacement to the plug. The synthetic example covers a plain skirt only and excludes holding capacity.

Prompt:

> A 5 m diameter suction anchor with a 0.025 m skirt wall is pushed 10 m into clay with an average DSS strength of 20 kPa and 30 kPa at the tip. With alpha 0.5, Nc 7.5 at the tip, Nc 9 for heave, a soil effective unit weight of 6 kN per cubic metre and 500 kN submerged weight, what underpressure is needed and is it below the allowable value?

Arguments:

```json
{
  "diameter_m": 5,
  "wall_thickness_m": 0.025,
  "penetration_m": 10,
  "su_dss_avg_kpa": 20,
  "su_tip_avg_kpa": 30,
  "alpha": 0.5,
  "nc_tip": 7.5,
  "nc_heave": 9,
  "gamma_kn_m3": 6,
  "weight_kn": 500
}
```

Result:

```json
{
  "side_shear_kn": 3125.8846903218446,
  "tip_resistance_kn": 111.35964209271542,
  "penetration_resistance_kn": 3237.24433241456,
  "required_underpressure_kpa": 142.2372299819373,
  "allowable_underpressure_kpa": 260.80808080808083,
  "within_allowable": true,
  "plug_heave_m": 0.20304050607080856
}
```

Warning: Plain skirt only. Inside stiffeners, thixotropy after a stop, cavitation and wall buckling are not checked.

The penetration resistance is Q = 99.5 pi x 0.5 x 20 + (7.5 x 30 + 6 x 10) x 0.124375 pi = 1030.446875 pi = 3237.244 kN. On the inside plan area of 6.125625 pi m2 the necessary underpressure is (1030.446875 pi - 500) / (6.125625 pi) = 142.237 kPa, below the allowable 9 x 2/3 x 30 + 0.5 x 20 x 49.5 / 6.125625 = 260.808 kPa.

## Inside ring stiffeners (Section A2.2)

For a stiffened skirt, replace both plain-skirt strengths with a `stiffeners` object. Supply one to ten distinct heights in `heights_m`, measured up from the tip. The rings share one width and height. The width must be less than half the inside diameter. Only rings below the mudline contribute.

Use finite numbers in the units and ranges in the tool schema. The two linear profiles start at the mudline. The DSS strength sets wall shear. The mean of compression, extension and DSS strengths sets tip and ring bearing. Supply the plug stand depth and the ring bearing factor.

Below the lowest embedded ring, the inside wall follows the outside shear rule. Above it the model uses the following rules.

- With one embedded ring, shear is zero down to the plug stand depth or the ring, whichever is shallower.
- When the plug stand depth exceeds every spacing between embedded rings, water is trapped and shear is zero.
- When the stand depth is at most every spacing, clay is trapped. Supply `su_remoulded_upper_kpa` for shear above the lowest ring. Only that ring bears. The tool refuses mixed water and clay compartments.

Each bearing ring contributes `nc_stiffener` times the mean strength at the ring times its area. The tool warns about interaction at spacings below ten widths without reducing resistance. The allowable pressure uses the inside shear. The heave estimate includes the embedded ring volume and excludes extra heave from a standing plug or trapped water.

### Interpreting the pressure check

The check applies only at the evaluated depth. A second ring entering the soil can reduce resistance. For the example below, set `alpha` to 0.25, `weight_kn` to 900, `heights_m` to [1, 8], `plug_stand_depth_m` to 1 and `su_remoulded_upper_kpa` to 1.25. At 7.8 m the resistance is 930.212 kN and the required pressure is +1.570 kPa. At 8.2 m the resistance falls to 866.976 kN and the required pressure is −1.716 kPa. The deeper result alone cannot establish that self-weight suffices throughout penetration.

[DNV-RP-E303, October 2005, Appendix A, A3.2, p. 20](https://rules.dnv.com/docs/pdf/dnvpm/codes/docs/2005-10/RP-E303.pdf#page=24) identifies the two-thirds multiplier on tip strength as a safety factor of 1.5. In the original example below, changing only `penetration_m` to 20 and `alpha` to 0.85 gives 11,080.606 kN resistance. The required 549.807 kPa exceeds the allowable 535.818 kPa. The check returns `within_allowable: false` and warns of plug heave risk at that depth. It cannot predict whether or when the plug will fail.

### Worked example

Arguments (the digitalmodel #8264 hand case: su_DSS = 5 + 1.5 z kPa, su_av = 5 + 2 z kPa, one 0.1 m by 0.02 m ring 3 m above the tip, plug standing 2 m):

```json
{
  "diameter_m": 5,
  "wall_thickness_m": 0.025,
  "penetration_m": 10,
  "alpha": 0.5,
  "nc_tip": 7.5,
  "nc_heave": 9,
  "gamma_kn_m3": 6,
  "weight_kn": 500,
  "stiffeners": {
    "heights_m": [3],
    "width_m": 0.1,
    "height_m": 0.02,
    "nc_stiffener": 7.5,
    "plug_stand_depth_m": 2,
    "su_dss_mudline_kpa": 5,
    "su_dss_gradient_kpa_m": 1.5,
    "su_av_mudline_kpa": 5,
    "su_av_gradient_kpa_m": 2
  }
}
```

Result (without `not_established`):

```json
{
  "outside_shear_kn": 981.7477042468104,
  "inside_shear_kn": 870.8494835750907,
  "stiffener_bearing_kn": 217.1233222712247,
  "tip_resistance_kn": 96.70705760683181,
  "penetration_resistance_kn": 2166.4275676999578,
  "required_underpressure_kpa": 86.59367320201689,
  "allowable_underpressure_kpa": 195.25252525252526,
  "within_allowable": true,
  "plug_heave_m": 0.20462401795735077,
  "inside_wall_condition": "gap above first stiffener to plug return depth"
}
```

The skirt resistance is Q = 312.5 pi (outside) + 277.2 pi (inside, 0.5 su_DSS over 2 to 10 m) + 69.1125 pi (ring at 7 m, 7.5 x 19 kPa x 0.485 pi) + 30.7828125 pi (tip) = 689.5953125 pi = 2166.428 kN. The allowable underpressure is 9 x 2/3 x 25 + 277.2 / 6.125625 = 195.253 kPa, above the necessary 86.594 kPa.
