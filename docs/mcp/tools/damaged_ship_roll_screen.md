# `damaged_ship_roll_screen`

`damaged_ship_roll_screen` returns the linear roll amplitude of a damaged ship or barge in a regular wave, with the moving floodwater as one slack rectangular surface: the natural, encounter and sloshing periods, the wave and floodwater roll moments and their shares, and the margin to a limit angle when one is given. It is a port of digitalmodel `naval_architecture.damaged_ship_roll.damaged_ship_roll` (digitalmodel #9478, engine #9484), linear branch only.

Prompt:

> A damaged barge of 12,000 t has a damaged GM of 3.2 m, with the static free surface, an effective roll radius of gyration of 9.5 m and roll damping of 0.06 of critical; its roll is verified linear to 8 deg. Floodwater lies as one slack surface 20 m long, 10 m wide and 2 m deep, permeability 0.95, density 1025 kg/m³ and sloshing damping 0.1. A regular wave 2 m high of 14 s period meets it at heading 90 deg and 0 m/s. What is the roll amplitude, and the margin to a downflooding angle of 12 deg?

Arguments:

```json
{
  "displacement_t": 12000,
  "damping_ratio": 0.06,
  "effective_radius_m": 9.5,
  "wave_height_m": 2,
  "wave_period_s": 14,
  "heading_deg": 90,
  "speed_m_s": 0,
  "floodwater": {
    "length_m": 20,
    "breadth_m": 10,
    "depth_m": 2,
    "permeability": 0.95,
    "density_kg_m3": 1025,
    "slosh_damping_ratio": 0.1
  },
  "damaged_gm_m": 3.2,
  "linear_limit_deg": 8,
  "limit_angle_deg": 12
}
```

Result:

```json
{
  "natural_period_s": 10.653540980482637,
  "encounter_period_s": 14,
  "sloshing_period_s": 4.796058029574955,
  "damaged_gm_m": 3.2,
  "damping_ratio": 0.06,
  "linear_limit_deg": 8,
  "linear_amplitude_deg": 2.7594550609737025,
  "linear_valid": true,
  "integrated_amplitude_deg": null,
  "roll_amplitude_deg": 2.7594550609737025,
  "vanishing_angle_deg": null,
  "range_end_deg": 12,
  "margin_deg": 9.240544939026297,
  "wave_moment_nm": 7734547.122486353,
  "floodwater_moment_nm": 117700.32361665038,
  "wave_share": 0.9850106196443079,
  "floodwater_share": 0.014989380355692172
}
```

Warning: Vanishing angle not established. Margin uses available range only.

In round figures: roll amplitude 2.759 deg, margin 9.241 deg to the 12 deg angle; natural period 10.654 s, sloshing period 4.796 s. The wave gives 98.5 % of the roll moment and the moving floodwater 1.5 %.

Hand check: the wave slope is (2 pi / 14)^2 x 2 / (2 x 9.81) = 0.02053, and C = 12,000 t x 9.81 x 3.2 m = 3.767e8 N m/rad, so the wave moment is 7.735e6 N m. The natural period is 2 pi x 9.5 / sqrt(9.81 x 3.2) = 10.654 s. The closed-form resonance of the digitalmodel #9478 engine checks (JMSE 14 (2026) 1829 eqs. 8-10 and 19) is a golden case: sloshing at twice the wave frequency gives H = 1.2 - 0.4i, Z / C = 0.2i and M / C = 0.01, so the roll is 0.05 rad.

Method: one-degree-of-freedom linear roll at the encounter frequency, Theta = M / (C + K - I we^2 + i we (B + B_tank)). The floodwater moment is rho l b^3 / 12 (USNA EN400, Summer 2020, 4.8.3.1) with an assumed single-mode sloshing gain; only its excess over the static free surface is added, because the damaged GM already holds the static term.

Limits: damaged GM with an independently verified 10 % linear limit of GZ, and damping as a fraction of critical. The engine also takes a damaged GZ table, a lost-buoyancy result and damping components, and integrates the roll in time above the linear limit; those inputs are not in this tool, which refuses a roll above `linear_limit_deg`. Without a GZ curve or `limit_angle_deg` the range of stability is not established, and with a limit angle alone the angle of vanishing stability is not established. The encounter frequency must be below 0.8 of the sloshing frequency, and roll is limited to 15 deg and to a wall rise of 20 % of the flooded depth. No progressive flooding or flow through the breach. Planning screen only; not for decisions aboard or in place of damage stability rules.
