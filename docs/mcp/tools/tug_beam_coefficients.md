# `tug_beam_coefficients`

`tug_beam_coefficients` gives the beam (90 deg) wind and current force coefficients and yaw moment coefficients of a ship from UFC 4-159-03 (12 March 2020, a superseded edition, free from the Whole Building Design Guide), values and equation numbers only. The transverse wind coefficient is Cyw = C [(0.5 (hs + hh)/hr)^(2/7) As + (0.5 hh/hr)^(2/7) AH] / Ay with hr = 10 m (Eq. 4-2) and the empirical C of Table 4-2 (0.82 hull dominated, 0.92 typical, 1.02 extensive superstructure), times the shape function of Eq. 4-3, which is 1 at beam wind. The wind yaw coefficient is Eq. 4-8 with a row of Table 4-5. The transverse current coefficient is Cyc = C0 + (C1 - C0)(T/d)^K with C0 = 0.22 sqrt(chi), chi = LwL^2 Am/(B V) and Am = Cm B T, C1 = 3.2 and K = 2 (Eq. 4-10, Seelig et al. 1992), and the current yaw coefficient is Cyc times the eccentricity ratio ec/LwL = a + b theta of Eq. 4-25 and Table 4-10. The outputs `wind_area_m2`, `wind_cy`, `wind_cn`, `cur_area_m2`, `cur_cy`, `cur_cn` and `length_m` are the drag-form inputs of `tug_push_alongside`. The spread is C over 0.82 to 1.02 and K over 2, 3 and 5. It is a port of digitalmodel `tug.ufc_beam_coefficients.beam_coefficients`, part of digitalmodel issue 7718. The yaw sign follows UFC 4-159-03 Figure 3-3 (about the centre of gravity); its mapping to the `tug_push_alongside` convention (bow away from the tugs positive, about midships) is not established, and neither are the ROM 3.1 coefficients nor the spread between ROM 3.1 and UFC 4-159-03. Currents above 1.5 m/s and restricted channels are outside Eq. 4-10. The inputs below are the destroyer of UFC Figure 4-5 above water and the FFG-7 of Figure 4-11 below water.

Prompt:

> A ship lies in 15 m of water. Above water its superstructure stands 23.9 m high with 1203 square metres of side area, the hull 6.43 m high with 1036.1 square metres, 2239 square metres in all; treat it as a typical ship with a midships superstructure. Below water it is 124.36 m on the waterline, 11.58 m beam and 4.389 m draft, midship coefficient 0.78, displacing 3555.7 cubic metres, a Series 60 hull form. What are its beam wind and current force and yaw coefficients for a tug push screen?

Arguments:

```json
{
  "wind_ship_type": "typical",
  "wind_yaw_row": "others_midships_superstructure",
  "current_hull": "series_60",
  "water_depth_m": 15,
  "super_height_m": 23.9,
  "hull_height_m": 6.43,
  "super_area_m2": 1203,
  "hull_area_m2": 1036.1,
  "side_area_m2": 2239,
  "lwl_m": 124.36,
  "beam_m": 11.58,
  "draft_m": 4.389,
  "midship_coef": 0.78,
  "volume_m3": 3555.7
}
```

Result:

```json
{
  "wind_area_m2": 2239,
  "wind_cy": 0.8646042533099082,
  "wind_cn": -1.2246467991473533e-17,
  "wind_cy_low": 0.7706255301240484,
  "wind_cy_high": 0.9585829764957676,
  "cur_area_m2": 545.81604,
  "cur_cy": 1.0502145937827743,
  "cur_cn": 0.028040729654000132,
  "cur_cy_low": 0.8539705433485028,
  "cur_cy_high": 1.0502145937827743,
  "t_over_d": 0.2926,
  "chi": 14.89006174110077,
  "eccentricity_ratio": 0.026700000000000057,
  "length_m": 124.36
}
```

Warning: The yaw moment sign follows UFC 4-159-03 Figure 3-3 (about the centre of gravity). Mapping it to tug_push_alongside (bow away from the tugs positive, about midships) is the caller's and is not established here.

Warning: ROM 3.1 coefficients and the spread between ROM 3.1 and UFC 4-159-03 are not established.

The beam wind force coefficient is 0.865 on 2239 square metres (0.771 to 0.959 over the empirical C), and the wind yaw coefficient of the midships row is zero at 90 deg. The beam current force coefficient is 1.050 on 545.816 square metres at T/d 0.2926 (chi 14.89; 0.854 with K = 5), and the current yaw coefficient is 0.0280. These feed `tug_push_alongside` as `wind_cy`, `cur_cy` and the other drag-form inputs.
