# `stiffened_caisson_installation`

`stiffened_caisson_installation` checks the installation of a suction caisson (skirted anchor) with inside ring stiffeners in clay at one penetration depth, to DNV-RP-E303 (October 2005) Appendix A. Strengths are linear in depth: su,DSS for wall shear and su,av (the mean of compression, extension and DSS strength) at the skirt tip and at each stiffener. The outside wall carries alpha su,DSS over the full depth. Section A2.2 sets the inside wall: as outside below the first stiffener; above it, for one stiffener, no shear from the mudline to the plug return depth; for more stiffeners, no shear when water is trapped (the plug stands deeper than every spacing) or the remoulded strength when clay is trapped, with only the first stiffener bearing. Each bearing stiffener adds Nc su,av times its ring area. Eq. (A-2) gives the necessary underpressure, Eq. (A-3) the allowable underpressure with the inside shear above, and Section A2.4 the plug heave with the stiffener volume. It is a port of digitalmodel `geotechnical.suction_caisson_installation.stiffened_caisson_installation`, part of digitalmodel issue 7318. The plug stand depth and the stiffener bearing factor are inputs: A2.2 derives the first from special tests and gives no number for the second. Not checked: outside stiffeners (A2.3), thixotropy after a stop (A3.1), cavitation and wall buckling under suction (A3.2), sand layers and holding capacity. The inputs below are the engine's synthetic hand case.

Prompt:

> A 5 m suction anchor with a 0.025 m skirt and one inside ring stiffener 0.1 m wide and 0.02 m high, 3 m above the tip, is pushed 10 m into clay with DSS strength 5 + 1.5 z kPa and average strength 5 + 2 z kPa. With alpha 0.5, Nc 7.5 at the tip and stiffener, Nc 9 for heave, gamma' 6 kN/m3, 500 kN submerged weight and the plug standing 2 m above the stiffener, what underpressure is needed and is it below the allowable value?

Arguments:

```json
{
  "diameter_m": 5,
  "wall_thickness_m": 0.025,
  "penetration_m": 10,
  "su_dss_0_kpa": 5,
  "su_dss_k_kpa_m": 1.5,
  "su_av_0_kpa": 5,
  "su_av_k_kpa_m": 2,
  "alpha": 0.5,
  "nc_tip": 7.5,
  "nc_heave": 9,
  "gamma_kn_m3": 6,
  "weight_kn": 500,
  "ring_heights_m": [
    3
  ],
  "ring_width_m": 0.1,
  "ring_height_m": 0.02,
  "nc_ring": 7.5,
  "plug_stand_m": 2
}
```

Result:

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

Warning: Inside stiffeners only: plug stand depth and stiffener Nc are inputs; thixotropy (A3.1), cavitation and wall buckling are not checked.

The stiffener lies at 7 m depth. The inside wall carries no shear over 0 to 2 m and pi x 4.95 x 0.5 x 8 x 14 = 277.2 pi kN over 2 to 10 m; the outside wall pi x 5 x 0.5 x 10 x 12.5 = 312.5 pi kN. The stiffener bears 7.5 x 19 x 0.485 pi kN and the tip (7.5 x 25 + 6 x 10) x 0.124375 pi kN, so Q = 689.5953125 pi = 2166.428 kN. On the inside plan area of 6.125625 pi m2 the necessary underpressure is (2166.428 - 500) / 19.244 = 86.594 kPa, below the allowable 9 x 2/3 x 25 + 277.2 / 6.125625 = 195.253 kPa.
