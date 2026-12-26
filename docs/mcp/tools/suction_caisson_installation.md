# `suction_caisson_installation`

`suction_caisson_installation` checks the installation of a suction caisson (skirted anchor) in clay at one penetration depth, to DNV-RP-E303 (October 2005) Appendix A. Eq. (A-1) gives the penetration resistance as side shear alpha su,D on the inside and outside skirt wall area plus tip bearing (Nc su,tip + gamma' z) on the rim area. Eq. (A-2) gives the necessary underpressure (Qtot - W') on the inside plan area, and Eq. (A-3) the allowable underpressure against plug heave, Nc (2/3) su,tip plus the inside wall shear over the inside plan area, with Nc from 6.2 to 9 by depth/diameter ratio. Section A2.4 gives the plug heave from the skirt volume, with half of the self-weight penetration volume going inside. It is a port of digitalmodel `geotechnical.suction_caisson_installation.suction_caisson_installation`, part of digitalmodel issue 7318. Not checked: inside stiffeners (A2.2), outside stiffeners (A2.3), thixotropy after a stop (A3.1), cavitation and wall buckling under suction (A3.2), sand layers and holding capacity. The inputs below are a synthetic caisson chosen for hand arithmetic.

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

Warning: Plain skirt: inside stiffeners (A2.2), thixotropy after a stop (A3.1), cavitation and wall buckling are not checked.

The penetration resistance is Q = 99.5 pi x 0.5 x 20 + (7.5 x 30 + 6 x 10) x 0.124375 pi = 1030.446875 pi = 3237.244 kN. On the inside plan area of 6.125625 pi m2 the necessary underpressure is (3237.244 - 500) / 19.244 = 142.237 kPa, below the allowable 9 x 2/3 x 30 + 0.5 x 20 x 49.5 / 6.125625 = 260.808 kPa.
