# `blowdown_fire_screen`

In the example below, the wall reaches its rupture strength at **117.75 s**, before blowdown starts at 180 s. Starting blowdown at detection moves the predicted rupture to 274.75 s. This screen applies to a dry, thin wall with a Biot number below 0.1.

## Inputs

Supply finite numbers in the stated units. The server also reads plain numeric text. Both curves need complete pairs with strictly increasing first columns and non-negative second columns.

| Field | First column | Second column | Points |
|---|---|---|---|
| `p_curve` | Time since blowdown began (s) | Gauge pressure (MPa) | 1 to 50 |
| `s_curve` | Wall temperature (°C) | Rupture strength (MPa) | 2 to 50 |

The first pressure pair must be `[0, p0_mpa]`. The comparison shows the unit of each cell for up to four pairs. Longer curves give the range and count for each column. Both HTML and Markdown reports list the units in column order.

For missing, malformed or negative pressures and strengths, the prompt asks for MPa and identifies the row and column, counting from zero. For example, `p_curve.1.1` is the gauge pressure in the second row. Times in seconds and temperatures in °C must increase from one row to the next.

- Incident flux `q_kw_m2`, wall thickness `wt_m`, outside diameter `od_m`, density `rho_kg_m3`, specific heat `cp_j_kg_k`, conductivity `k_w_m_k` and initial gauge pressure `p0_mpa` must be positive.
- Absorptivity `alpha` must be greater than zero and at most one. Emissivity `eps` ranges from zero to one. Convection coefficient `h_w_m2_k` and blowdown delay `delay_s` must be non-negative.
- Initial wall and sink temperatures `wall_c` and `sink_c` must exceed −273.15 °C. Fire duration `fire_s` must be positive and at most 86,400 s. The screen allows up to 200,000 integration steps.

## Method and limits

The tool ports digitalmodel `technical_safety.blowdown_screen.screen_time_to_rupture`. It integrates the wall energy balance per unit area, ρ c t dT/dt = α q − ε σ (T⁴ − Tₛ⁴) − h (T − Tₛ), with absolute temperatures in kelvin. Fourth-order Runge–Kutta steps last at most one second and shorten for thermal losses and curve knots. Pressure holds until blowdown starts, follows the supplied curve and then holds at its last value.

Rupture occurs when the mean-diameter hoop stress p (Dₒ − t) / (2 t) first reaches the strength at the wall temperature. The screen refuses Dₒ/t below 20. At 20, the outer and inner radii are 10 and 9 wall thicknesses. Lamé bore stress divided by mean-diameter stress is 2(10² + 9²)/19² = 362/361. The screen therefore understates bore stress by at most 1/362, about 0.28%, over the accepted range. A ratio within 1e-9 (relative) of 20, such as 0.102 / 0.0051, counts as 20, the repository's rule for inclusive limits.

`lumped_model_valid` is true only when the Biot number is below 0.1 by more than 1e-9 (relative), so a Biot number that rounds to 0.09999999999999999 is not counted as valid. The digitalmodel screen uses a plain comparison and would call that value valid; this is the one intended difference from it.

The run ends at rupture or the end of the fire. If the temperature would leave the strength curve first, `stop_time_s` and `at_stop` describe the same boundary instant. For example, the 600 °C cap with immediate blowdown gives (600 − 20) × 39,250 / 100,000 = 227.65 s. If the initial temperature is already outside the curve, the stop time is zero and `at_stop` is null. Neither case establishes a rupture time.

The user supplies the flux, material properties, curves and start delay. The model omits heat flow to the contents, creep, longitudinal and local stresses, and blowdown hydraulics. It does not select a flux or water credit from `fire_heat_load` or decide whether blowdown is needed with `screen_blowdown_need`.

The publishers list transient conduction in Incropera et al., 6th ed., chapter 5, and pressure vessels in Roark, 7th ed., chapter 13. The precise references to sections 5.2 and 5.3 and Table 13.1 are assumed. The example uses a closed-form check.

## Worked example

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

## Continual improvement

Compare the screen against a published fire-exposure test with measured temperature, pressure and rupture time.
