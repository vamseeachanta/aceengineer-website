# `damaged_ship_roll_screen`

`damaged_ship_roll_screen` returns a bound on the roll amplitude of a damaged ship or barge in a regular wave, with the moving floodwater as one slack rectangular surface: the natural, encounter and sloshing periods, the linear roll, the roll over restoring 0.9 to 1.1 x GM with its harmonic allowance, the wave and floodwater roll moments and their shares, and the margin to a limit angle when one is given. It is a port of digitalmodel `naval_architecture.damaged_ship_roll.damaged_ship_roll` (digitalmodel #9478, engine #9484 as repaired by #9504), GM-only branch.

Prompt:

> A damaged barge of 12,000 t has a damaged GM of 3.2 m, with the static free surface, an effective roll radius of gyration of 9.5 m and roll damping of 0.1 of critical; its roll is verified linear to 8 deg. Floodwater lies as one slack surface 20 m long, 10 m wide and 2 m deep, permeability 0.95, density 1025 kg/m³ and sloshing damping 0.1. A regular wave 1 m high of 16 s period meets it at heading 90 deg and 0 m/s. What is the roll amplitude, and the margin to a downflooding angle of 12 deg?

Arguments:

```json
{
  "displacement_t": 12000,
  "damping_ratio": 0.1,
  "effective_radius_m": 9.5,
  "wave_height_m": 1,
  "wave_period_s": 16,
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
  "encounter_period_s": 16.0,
  "sloshing_period_s": 4.796058029574955,
  "damaged_gm_m": 3.2,
  "damping_ratio": 0.1,
  "linear_limit_deg": 8.0,
  "linear_amplitude_deg": 0.7911643506521306,
  "linear_valid": true,
  "linear_band_deg": [
    0.6754406297803229,
    0.952649077835795
  ],
  "harmonic_factor": 1.260437437320093,
  "integrated_amplitude_deg": null,
  "roll_amplitude_deg": 1.2007545623326994,
  "vanishing_angle_deg": null,
  "range_end_deg": 12.0,
  "margin_deg": 10.7992454376673,
  "wave_moment_nm": 2960881.320326807,
  "floodwater_moment_nm": 26034.332829388455,
  "wave_share": 0.991283874118816,
  "floodwater_share": 0.008716125881184044
}
```

Warning: Vanishing angle not established. Margin uses available range only.

In round figures: roll bound 1.201 deg, a conservative bound, not the calculated roll (calculated linear roll 0.791 deg; 0.953 deg at 0.9 x GM, times the harmonic factor 1.260), margin 10.799 deg to the 12 deg angle; natural period 10.654 s, sloshing period 4.796 s. The wave gives 99.1 % of the roll moment and the moving floodwater 0.9 %. When both moments are zero (zero wave height, or head or following seas) the shares are null and no percentage is stated.

Published model test: the DTMB 5415 damaged model of Begovic et al. (STAB 2015, Table 3) runs through this tool without a GZ table, as in the engine test that passes gz_curve=None: displacement 0.083 t, GM 0.0272478527 m, radius 0.136 m, damping 0.05, zero wave height, period 2 s, heading 90 deg, zero speed, linear limit 1 deg, floodwater 0.478 x 0.382 x 0.145 m, permeability 1, density 1000 kg/m³, sloshing damping 0.1. The natural period is 2 pi x 0.136 / sqrt(9.81 x 0.0272478527) = 1.652792 s against the measured 1.518 s, 8.880 % above; the tool does not close that gap (the floodwater inertia share is not established).

Hand check: the wave slope is (2 pi / 16)^2 x 1 / (2 x 9.81) = 0.007860, and C = 12,000 t x 9.81 x 3.2 m = 3.767e8 N m/rad, so the wave moment is 2.961e6 N m. The natural period is 2 pi x 9.5 / sqrt(9.81 x 3.2) = 10.654 s. The closed-form resonance of the digitalmodel #9478 engine checks is a golden case: sloshing at twice the wave frequency gives H = 1.2 - 0.4i, Z / C = 0.2i and M / C = 0.01, so the linear roll is 0.05 rad; at 0.9 and 1.1 x GM, |Z / C| = sqrt(0.1^2 + 0.2^2), so the band is 0.01 / sqrt(0.05) to 0.05 rad. With a 5 deg linear limit the same case is refused: the energy bound on the roll span is pi / sqrt(2) x 0.05 rad = 6.364 deg.

Method: one-degree-of-freedom linear roll at the encounter frequency, Theta = M / (C + K - I we^2 + i we (B + B_tank)), so |Theta| = |M| / sqrt((C + K - I we^2)^2 + (we (B + B_tank))^2), as derived in the repaired engine (digitalmodel #9504). The wave moment is M = r C (w^2 H / 2g) sin(mu), from JMSE 14 (2026) 1829 eq. 19 with the effective wave slope r taken as 1 (assumed) and the sin(mu) oblique projection (assumed). JMSE eqs. 9-10 are not used: as printed, their denominator omits the square on the real term (at normalised real part 0.1 and imaginary part 0.2 it gives 0.1 + 0.04 = 0.14 in place of 0.01 + 0.04 = 0.05). The free-surface mass moment is rho l b^3 / 12, in kg m (USNA EN400, Summer 2020, 4.8.3.1): for the barge, 1025 x 20 x 10^3 / 12 = 1,708,333 kg m. The moving floodwater torque `floodwater_moment_nm` is |mu g (rho l b^3 / 12) (H - 1) Theta|, in N m, with Theta in radians and H the assumed single-mode sloshing gain; only the excess H - 1 over the static free surface is used, because the damaged GM already holds the static term. For the barge, |H - 1| = 0.118423 and Theta = 0.0138084 rad (0.791164 deg), so the torque is 0.95 x 9.81 x 1,708,333 x 0.118423 x 0.0138084 = 26,034 N m. Because GZ may lie anywhere within the verified 10 % band, the roll is taken as the largest |Theta| over restoring 0.9 C to 1.1 C, resonance included, times 1 / (1 - s), where s bounds the mean heel and higher harmonics as a fraction of the peak (digitalmodel #9504).

Limits: damaged GM with an independently verified 10 % linear limit of GZ, and damping as a fraction of critical. The tool refuses when the band roll or the roll with its harmonic allowance exceeds `linear_limit_deg`, when the energy bound pi / sqrt(2) x M / (we (B + B_tank)) on the roll span reaches it (near resonance), when s reaches 0.5 (near a superharmonic resonance), and when a negative floodwater stiffness cannot exclude a nonzero mean heel. The engine also takes a damaged GZ table, a lost-buoyancy result and damping components, and integrates the roll in time; those inputs are not in this tool. Without a GZ curve or `limit_angle_deg` the range of stability is not established, and with a limit angle alone the angle of vanishing stability is not established. The encounter frequency must be below 0.8 of the sloshing frequency, and roll is limited to 15 deg and to a wall rise of 20 % of the flooded depth. No progressive flooding or flow through the breach. Planning screen only; not for decisions aboard or in place of damage stability rules.
