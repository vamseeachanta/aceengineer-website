# `semisub_heave`

`semisub_heave` estimates the heave natural period, the cancellation period (the wave period at which column and pontoon forces cancel) and a heave RAO table from 5 to 30 s by 1 s for a hull of vertical members: columns, pontoons and heave plates, each a circular or rectangular prism with its plan position and its bottom and top heights, z up from still water. It ports `digitalmodel.naval_architecture.semisub_heave.heave_screen`: Froude-Krylov pressure on the wetted horizontal faces with a strip added-mass correction, z/ζ = F / (C - (M + A) ω² + i ω B), C = ρ g A_w (Faltinsen 1990, Ch. 3 and 4).

- The total heave added mass `added_mass_t` is required and is shared by the submerged members in proportion to plan area. The digitalmodel pontoon-coefficient path is not offered by the tool.
- Each submerged member's added-mass force is a33 ω² times sinh k(z_c + h) / sinh kh at its mid-height z_c, the fluid's vertical acceleration; the pressure on the faces uses cosh k(z + h) / cosh kh. Both reduce to e^{kz} in deep water.
- Members may share a face but not a volume: two members that overlap by more than 1 micrometre are refused, as digitalmodel refuses them (digitalmodel #6438), because the shared volume would count twice. Run a column down to the pontoon top, not through the pontoon.
- Without `damping_kn_s_m` there is no RAO value within 15 % of the natural period; those rows read `null`.
- A screening estimate, not a diffraction analysis. It approves no design. digitalmodel refuses its RAO where a diffraction reference differs by more than 20 % between 13 and 17 s; the tool takes no reference, so compare with a diffraction result before use.

Prompt:

> An invented semisubmersible has two side pontoons 72 m by 12 m and two cross pontoons 12 m by 48 m, with their tops 12 m below still water and their bottoms at a draft of twenty metres, and four 12 m square columns centred 30 m off both centre lines that rise 16 m above still water. It weighs 30,700.8 t, with 12,000 t heave added mass and 500 kN s/m damping, in 1000 m of water. What are its heave natural and cancellation periods and its heave RAO?

Arguments:

```json
{
  "members": [
    {
      "x_m": 0,
      "y_m": -30,
      "z_bottom_m": -20,
      "z_top_m": -12,
      "length_m": 72,
      "width_m": 12
    },
    {
      "x_m": 0,
      "y_m": 30,
      "z_bottom_m": -20,
      "z_top_m": -12,
      "length_m": 72,
      "width_m": 12
    },
    {
      "x_m": -30,
      "y_m": 0,
      "z_bottom_m": -20,
      "z_top_m": -12,
      "length_m": 12,
      "width_m": 48
    },
    {
      "x_m": 30,
      "y_m": 0,
      "z_bottom_m": -20,
      "z_top_m": -12,
      "length_m": 12,
      "width_m": 48
    },
    {
      "x_m": -30,
      "y_m": -30,
      "z_bottom_m": -12,
      "z_top_m": 16,
      "length_m": 12,
      "width_m": 12
    },
    {
      "x_m": -30,
      "y_m": 30,
      "z_bottom_m": -12,
      "z_top_m": 16,
      "length_m": 12,
      "width_m": 12
    },
    {
      "x_m": 30,
      "y_m": -30,
      "z_bottom_m": -12,
      "z_top_m": 16,
      "length_m": 12,
      "width_m": 12
    },
    {
      "x_m": 30,
      "y_m": 30,
      "z_bottom_m": -12,
      "z_top_m": 16,
      "length_m": 12,
      "width_m": 12
    }
  ],
  "mass_t": 30700.8,
  "added_mass_t": 12000,
  "damping_kn_s_m": 500,
  "water_depth_m": 1000
}
```

Result:

```json
{
  "waterplane_area_m2": 576,
  "stiffness_kn_m": 5789.846159999999,
  "added_mass_t": 12000,
  "natural_period_s": 17.063352472894902,
  "cancellation_period_s": 15.04314864694783,
  "rao_table": [
    {
      "period_s": 5,
      "rao_m_m": 0.001958252519652779
    },
    {
      "period_s": 6,
      "rao_m_m": 0.04424098109855111
    },
    {
      "period_s": 7,
      "rao_m_m": 0.014985189383135769
    },
    {
      "period_s": 8,
      "rao_m_m": 0.07258126433817637
    },
    {
      "period_s": 9,
      "rao_m_m": 0.1712939669683159
    },
    {
      "period_s": 10,
      "rao_m_m": 0.25546932447030846
    },
    {
      "period_s": 11,
      "rao_m_m": 0.31557274071416047
    },
    {
      "period_s": 12,
      "rao_m_m": 0.34755909431119714
    },
    {
      "period_s": 13,
      "rao_m_m": 0.34548465665434086
    },
    {
      "period_s": 14,
      "rao_m_m": 0.29270042028756893
    },
    {
      "period_s": 15,
      "rao_m_m": 0.1349792270947508
    },
    {
      "period_s": 16,
      "rao_m_m": 0.38500927299899046
    },
    {
      "period_s": 17,
      "rao_m_m": 4.2662023200635515
    },
    {
      "period_s": 18,
      "rao_m_m": 2.0451279635572224
    },
    {
      "period_s": 19,
      "rao_m_m": 1.4540963356963463
    },
    {
      "period_s": 20,
      "rao_m_m": 1.261381666314724
    },
    {
      "period_s": 21,
      "rao_m_m": 1.1703136171328397
    },
    {
      "period_s": 22,
      "rao_m_m": 1.1191534038947535
    },
    {
      "period_s": 23,
      "rao_m_m": 1.0873669370995256
    },
    {
      "period_s": 24,
      "rao_m_m": 1.0662604749062463
    },
    {
      "period_s": 25,
      "rao_m_m": 1.0515638380578791
    },
    {
      "period_s": 26,
      "rao_m_m": 1.0409565455408138
    },
    {
      "period_s": 27,
      "rao_m_m": 1.0330816002188106
    },
    {
      "period_s": 28,
      "rao_m_m": 1.0270999008766069
    },
    {
      "period_s": 29,
      "rao_m_m": 1.02246927395953
    },
    {
      "period_s": 30,
      "rao_m_m": 1.0188267023439828
    }
  ]
}
```
