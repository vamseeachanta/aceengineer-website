# `blowdown_fire_screen`

`blowdown_fire_screen` heats one wall section of a vessel or pipe in a fire and finds when it ruptures while the vessel blows down. The wall is one lumped temperature per unit area, rho c t dT/dt = alpha q - eps sigma (T^4 - Ts^4) - h (T - Ts), integrated by RK4 in steps of at most 1 s, shortened to the wall's thermal time constant (Incropera et al., 6th ed., 2007, 5.3). The gauge pressure `p0_mpa` holds until blowdown starts `delay_s` after detection, then follows `p_curve` (time after blowdown start, MPa). Rupture is the first time the thin-wall hoop stress p (D_o - t) / (2 t) (Roark, 7th ed., Table 13.1) reaches the strength of `s_curve` (wall temperature, MPa). The run stops at rupture, at the end of the fire `fire_s`, or at the instant the wall temperature reaches the end of `s_curve`, beyond which the rupture time is not established; `stop_time_s` and `at_stop` are both that instant. The thin-wall stress needs `od_m` of at least 20 wall thicknesses: there it is at most 0.28 % below the Lamé bore stress, and thicker walls are refused. The incident flux `q_kw_m2`, the wall properties (`wt_m`, `od_m`, `rho_kg_m3`, `cp_j_kg_k`, `k_w_m_k`, absorptivity `alpha`, emissivity `eps`, convection `h_w_m2_k`, start and sink temperatures `wall_c` and `sink_c`) and both curves are the user's; the tool bundles none of them. The result holds for a Biot number below 0.1 and for a wall not wetted by liquid; heat to the contents, creep, longitudinal and local stresses and the blowdown hydraulics are not calculated. It is a port of digitalmodel `technical_safety.blowdown_screen.screen_time_to_rupture`. The edition-keyed flux choice of `fire_heat_load` and the need-and-delay screen `screen_blowdown_need` are not ported.

Prompt:

> A steel vessel wall 0.01 m thick and 0.51 m in outside diameter (7850 kg/m³, 500 J/(kg K), 45 W/(m K)) sees an incident fire flux of 100 kW/m² with absorptivity 1, emissivity 0 and convection 0 W/(m² K), from 20 °C with surroundings at 20 °C. It is at 10 MPa gauge; blowdown starts 180 s after detection and takes the pressure to 2 MPa over 60 s. The rupture stress falls linearly from 400 MPa at 20 °C to 0 at 820 °C. When does the wall rupture in a 600 s fire?

Arguments:

```json
{
  "q_kw_m2": 100,
  "wt_m": 0.01,
  "od_m": 0.51,
  "rho_kg_m3": 7850,
  "cp_j_kg_k": 500,
  "k_w_m_k": 45,
  "alpha": 1,
  "eps": 0,
  "h_w_m2_k": 0,
  "wall_c": 20,
  "sink_c": 20,
  "p0_mpa": 10,
  "p_curve": [
    [
      0,
      10
    ],
    [
      60,
      2
    ]
  ],
  "s_curve": [
    [
      20,
      400
    ],
    [
      820,
      0
    ]
  ],
  "delay_s": 180,
  "fire_s": 600
}
```

Result:

```json
{
  "status": "rupture",
  "time_to_rupture_s": 117.75000000000027,
  "stop_time_s": 117.75000000000027,
  "peak_wall_temperature_c": 320,
  "biot_number": 0,
  "lumped_model_valid": true,
  "samples": 119,
  "at_stop": {
    "wall_temperature_c": 320,
    "pressure_mpa": 10,
    "hoop_stress_mpa": 250,
    "strength_mpa": 250
  }
}
```

Warning: Heat taken by the contents is not modelled: the result applies to a wall section not wetted by liquid.

With no losses the wall heats at 100,000 / 39,250 = 2.5478 K/s. At 10 MPa the hoop stress is 10 x 0.50 / 0.02 = 250 MPa, which equals the strength 400 (1 - (T - 20) / 800) at 320 °C, reached after 300 x 39,250 / 100,000 = 117.75 s, before blowdown starts at 180 s. All inputs of this example are synthetic.
