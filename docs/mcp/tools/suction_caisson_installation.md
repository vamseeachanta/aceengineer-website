# `suction_caisson_installation`

`suction_caisson_installation` compares required and allowable underpressure at a single depth in clay. Check intermediate depths separately. The calculation uses digitalmodel `geotechnical.suction_caisson_installation.suction_caisson_installation`.

Attribution to DNV-RP-E303 (October 2005) Appendix A is assumed. The equations, factors, plug heave allocation and clause numbers have not been verified against that edition. [DNV](https://www.dnv.com/energy/standards-guidelines/dnv-rp-e303-geotechnical-design-and-installation-of-suction-anchors-in-clay/) lists April 2017, amended October 2021.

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

The penetration resistance is Q = 99.5 pi x 0.5 x 20 + (7.5 x 30 + 6 x 10) x 0.124375 pi = 1030.446875 pi = 3237.244 kN. On the inside plan area of 6.125625 pi m2 the necessary underpressure is (3237.244 - 500) / 19.244 = 142.237 kPa, below the allowable 9 x 2/3 x 30 + 0.5 x 20 x 49.5 / 6.125625 = 260.808 kPa.
