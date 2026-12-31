# `riser_viv_screen`

`riser_viv_screen` screens a riser for vortex-induced vibration (VIV). For each mode it computes the natural frequency of a uniform beam, the reduced velocity Vr = U / (f_n D) over the current range and whether the mode locks in: cross-flow for Vr 3 to 16 (DNV-RP-C205, October 2010, Sec. 9.1.7) and in-line for Vr 1 to 4.5 when the stability parameter Ks is at most 1.8 (Sec. 9.6.3.2, steady current; until 31 Dec 2026 the tool used 1 to 3.5 with no Ks limit). It then applies the escalation rules of digitalmodel and, where none fires, a narrow-band Miner damage rate from a DNV-RP-C203 (2011) curve. It is a port of digitalmodel `viv_screening.workflow.router`, with the same numbers, verdicts and reasons. The tool is a screen. It approves no design and does not replace a fatigue analysis of the riser: a riser that the screen cannot clear reads `escalate`, never `pass`.

## Two paths

- **Short path** (no `power_in`): the unit modal stress at A/D = 1 is an input (`modal_stress_mpa`). The screen escalates on lock-in without it (T1), on a cross-flow A/D above 0.8 (T2) and on three or more locked modes (T3).
- **Long-riser path** (`power_in` given, digitalmodel #4868): for a pinned riser longer than 100 hydrodynamic diameters, T1 to T3 are replaced. A locked mode counts where its power-in length, the length over which the local current gives Vr 4 to 8, is more than `power_in` of the riser length. The current profile is clipped to the riser and integrated exactly over each linear segment. The dominant counted mode has the largest integral of U^3 over that length. Its stress range is 2 E (OD/2) D (n pi / L)^2 A/D. The verdict is `fail` when its life is below the design life times the DFF and at most `escalate` when it uses more than 10 % of the allowable damage (T10). Only the dominant mode is counted; the multi-mode response is not modelled.

The power-in cut-off is an assumed input; digitalmodel #4868 uses 0.10. The tool always returns the verdict at 0.05 and at 0.20 as well (`long_riser_pass_fail_at_5_percent`, `long_riser_pass_fail_at_20_percent` and `power_in_sensitivity`), so that the effect of the assumption is visible.

## Rules that escalate

| Rule | Fires when |
|---|---|
| T1 | a mode locks in on the short path and no unit modal stress is given |
| T2 | a cross-flow A/D exceeds 0.8 on the short path |
| T3 | three or more modes lock in on the short path |
| T4 | the highest mode checked has not fallen below Vr 1: check more modes (`n_modes`, default 10) |
| T5 | the Reynolds number at the highest current is outside 300 to 1e7 |
| T6 | a mode locks in in-line: in-line fatigue is not assessed. The tool has no in-line model; digitalmodel assesses in-line VIV of free spans by DNV-RP-F105 Sec. 4.3 |
| T7 | a locked cross-flow mode has no modelled A/D (Vr outside 4 to 8) |
| T10 | the dominant long-riser mode uses more than 10 % of the allowable damage |

A FAIL stands even where T6 would apply: a response that is not modelled can only add damage. In practice T6 fires on most risers, because the higher modes pass through the in-line band; the screen then escalates and `long_riser_pass_fail` states the cross-flow verdict of the dominant mode only.

## Inputs

Pipe: `length_m`, `od_m`, `bore_m`, `youngs_modulus_mpa`, `mass_kg_m` (with contents and added mass), `tension_kn` (effective; zero unless both ends are pinned) and `boundary` (`pinned_pinned`, `fixed_fixed`, `fixed_free`, `fixed_pinned`). `hydro_diameter_m` is the diameter with buoyancy or strakes, for Vr, Re and A/D; omitted, it is the OD. Current: `current_speed_m_s` (uniform) or `current_profile` (depth along the riser from its top and speed, linear between points and constant beyond them). Water and response: `nu_m2_s` (kinematic viscosity), `mass_ratio` m* = (m + m_a) / (rho pi D^2 / 4), `damping` (fraction of critical) and `exposure` (share of the year with this current). Fatigue: `design_life_years`, `dff`, `sn_class` and `sn_env` (`air`, `seawater_cp`, `free_corrosion`). No input has a physics default.

The inputs below are invented. They are the digitalmodel long-riser test case (`tests/riser_capability/test_viv_long_riser_4868.py`) with 25 modes instead of 60.

Prompt:

> Screen an invented 1,000 m riser for vortex-induced vibration: pipe OD 0.5334 m, bore 0.4826 m, buoyancy diameter 1.3 m, modulus 207,000 MPa, mass 900 kg/m with contents and added mass, effective tension 4,000 kN, pinned at both ends. The current falls linearly from 1.0 m/s at depth 0 m to 0 m/s at depth 1,000 m. Kinematic viscosity 0.00000119 square metres per second, mass ratio 0.7, damping 0.01 of critical, current present 0.05 of the year. Design life 25 years, DFF 10, curve F1 in seawater with cathodic protection, 25 modes, long-riser path with a power-in cut-off of 0.1.

Arguments:

```json
{
  "length_m": 1000,
  "od_m": 0.5334,
  "bore_m": 0.4826,
  "hydro_diameter_m": 1.3,
  "youngs_modulus_mpa": 207000,
  "mass_kg_m": 900,
  "tension_kn": 4000,
  "boundary": "pinned_pinned",
  "current_profile": [
    {
      "depth_m": 0,
      "speed_m_s": 1
    },
    {
      "depth_m": 1000,
      "speed_m_s": 0
    }
  ],
  "nu_m2_s": 1.19e-06,
  "mass_ratio": 0.7,
  "damping": 0.01,
  "exposure": 0.05,
  "design_life_years": 25,
  "dff": 10,
  "n_modes": 25,
  "sn_class": "F1",
  "sn_env": "seawater_cp",
  "power_in": 0.1
}
```

Result:

```json
{
  "screening_pass_fail": "escalate",
  "escalation_required": true,
  "escalation_rules": [
    "T6"
  ],
  "escalation_reason": "T6: in-line lock-in present; in-line fatigue is not assessed by this screening, so cross-flow damage alone cannot clear it. This tool has no in-line model; digitalmodel assesses in-line VIV of free spans by DNV-RP-F105 Sec. 4.3",
  "recommended_tool": "SHEAR7/VIVANA-class detailed VIV analysis",
  "modes_checked": 25,
  "lock_in_count": 20,
  "cf_lock_in_count": 7,
  "il_lock_in_count": 20,
  "il_lock_in_unassessed": true,
  "lock_in_modes": [
    1,
    2,
    3,
    4,
    5,
    6,
    7,
    8,
    9,
    10,
    11,
    12,
    13,
    14,
    15,
    16,
    17,
    18,
    19,
    20
  ],
  "critical_mode": 1,
  "critical_vr": 6,
  "damage_rate_per_year": null,
  "life_years": null,
  "required_life_years": 250,
  "dff_margin": null,
  "stability_parameter_ks": 0.06908723080762551,
  "current_min_m_s": 0,
  "current_max_m_s": 1,
  "reynolds_number": 1092436.974789916,
  "strouhal_number": 0.2,
  "long_riser": {
    "power_in_fraction": 0.1,
    "counted_modes": [
      1,
      2,
      3,
      4,
      5
    ],
    "dominant_mode": 3,
    "unit_modal_stress_mpa": 6.374982079562852,
    "a_over_d": 0.9896904271318239,
    "stress_range_mpa": 12.618517474560562,
    "damage_rate_per_year": 7.460252939157084e-05,
    "damage_share_of_allowable": 0.018650632347892708,
    "life_years": 13404.37124794039
  },
  "long_riser_pass_fail": "pass",
  "length_over_diameter": 769.2307692307692,
  "long_riser_pass_fail_at_5_percent": "pass",
  "long_riser_pass_fail_at_20_percent": "pass",
  "power_in_sensitivity": [
    {
      "power_in_fraction": 0.05,
      "counted_modes": [
        1,
        2,
        3,
        4,
        5
      ],
      "dominant_mode": 3,
      "unit_modal_stress_mpa": 6.374982079562852,
      "a_over_d": 0.9896904271318239,
      "stress_range_mpa": 12.618517474560562,
      "damage_rate_per_year": 7.460252939157084e-05,
      "damage_share_of_allowable": 0.018650632347892708,
      "life_years": 13404.37124794039
    },
    {
      "power_in_fraction": 0.2,
      "counted_modes": [
        2,
        3,
        4
      ],
      "dominant_mode": 3,
      "unit_modal_stress_mpa": 6.374982079562852,
      "a_over_d": 0.9896904271318239,
      "stress_range_mpa": 12.618517474560562,
      "damage_rate_per_year": 7.460252939157084e-05,
      "damage_share_of_allowable": 0.018650632347892708,
      "life_years": 13404.37124794039
    }
  ],
  "modes": [
    {
      "mode": 1,
      "natural_frequency_hz": 0.033344490535256406,
      "vr_low": 0,
      "vr_high": 23.06920144476138,
      "governing_vr": 6,
      "cf_lock_in": true,
      "il_lock_in": true,
      "a_over_d": 0.9896904271318239,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0.173391350783,
      "power_in_u3": 3.38954174869
    },
    {
      "mode": 2,
      "natural_frequency_hz": 0.06675587952802009,
      "vr_low": 0,
      "vr_high": 11.523041485924734,
      "governing_vr": 6,
      "cf_lock_in": true,
      "il_lock_in": true,
      "a_over_d": 0.9896904271318239,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0.347130573546,
      "power_in_u3": 54.4506077132
    },
    {
      "mode": 3,
      "natural_frequency_hz": 0.10030084233704188,
      "vr_low": 0,
      "vr_high": 7.669235385341188,
      "governing_vr": 6,
      "cf_lock_in": true,
      "il_lock_in": true,
      "a_over_d": 0.9896904271318239,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0.478435619847,
      "power_in_u3": 231.500001024
    },
    {
      "mode": 4,
      "natural_frequency_hz": 0.13404561123594902,
      "vr_low": 0,
      "vr_high": 5.738574818960377,
      "governing_vr": 5.738574818960377,
      "cf_lock_in": true,
      "il_lock_in": true,
      "a_over_d": 0.9727807929189562,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0.302962821573,
      "power_in_u3": 190.984813927
    },
    {
      "mode": 5,
      "natural_frequency_hz": 0.16805576155910543,
      "vr_low": 0,
      "vr_high": 4.577235330073642,
      "governing_vr": 4.577235330073642,
      "cf_lock_in": true,
      "il_lock_in": true,
      "a_over_d": 0.488842912838958,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0.126110039893,
      "power_in_u3": 104.196815955
    },
    {
      "mode": 6,
      "natural_frequency_hz": 0.20239600681911227,
      "vr_low": 0,
      "vr_high": 3.8006222618722667,
      "governing_vr": 3.8006222618722667,
      "cf_lock_in": true,
      "il_lock_in": true,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 7,
      "natural_frequency_hz": 0.2371300053760644,
      "vr_low": 0,
      "vr_high": 3.243920009240696,
      "governing_vr": 3.243920009240696,
      "cf_lock_in": true,
      "il_lock_in": true,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 8,
      "natural_frequency_hz": 0.2723201809131553,
      "vr_low": 0,
      "vr_high": 2.824729209019151,
      "governing_vr": 2.25,
      "cf_lock_in": false,
      "il_lock_in": true,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 9,
      "natural_frequency_hz": 0.3080275585968417,
      "vr_low": 0,
      "vr_high": 2.4972790510525975,
      "governing_vr": 2.25,
      "cf_lock_in": false,
      "il_lock_in": true,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 10,
      "natural_frequency_hz": 0.3443116183895645,
      "vr_low": 0,
      "vr_high": 2.2341121476779167,
      "governing_vr": 2.2341121476779167,
      "cf_lock_in": false,
      "il_lock_in": true,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 11,
      "natural_frequency_hz": 0.3812301665564973,
      "vr_low": 0,
      "vr_high": 2.0177594448491036,
      "governing_vr": 2.0177594448491036,
      "cf_lock_in": false,
      "il_lock_in": true,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 12,
      "natural_frequency_hz": 0.4188392259819442,
      "vr_low": 0,
      "vr_high": 1.8365776687399622,
      "governing_vr": 1.8365776687399622,
      "cf_lock_in": false,
      "il_lock_in": true,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 13,
      "natural_frequency_hz": 0.4571929455013,
      "vr_low": 0,
      "vr_high": 1.6825079581823554,
      "governing_vr": 1.6825079581823554,
      "cf_lock_in": false,
      "il_lock_in": true,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 14,
      "natural_frequency_hz": 0.4963435280741597,
      "vr_low": 0,
      "vr_high": 1.5497951030316182,
      "governing_vr": 1.5497951030316182,
      "cf_lock_in": false,
      "il_lock_in": true,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 15,
      "natural_frequency_hz": 0.5363411772837166,
      "vr_low": 0,
      "vr_high": 1.4342191161352085,
      "governing_vr": 1.4342191161352085,
      "cf_lock_in": false,
      "il_lock_in": true,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 16,
      "natural_frequency_hz": 0.5772340613545297,
      "vr_low": 0,
      "vr_high": 1.3326150009680693,
      "governing_vr": 1.3326150009680693,
      "cf_lock_in": false,
      "il_lock_in": true,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 17,
      "natural_frequency_hz": 0.6190682936395752,
      "vr_low": 0,
      "vr_high": 1.2425620519318978,
      "governing_vr": 1.2425620519318978,
      "cf_lock_in": false,
      "il_lock_in": true,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 18,
      "natural_frequency_hz": 0.661887928339906,
      "vr_low": 0,
      "vr_high": 1.1621767617972607,
      "governing_vr": 1.1621767617972607,
      "cf_lock_in": false,
      "il_lock_in": true,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 19,
      "natural_frequency_hz": 0.7057349700854051,
      "vr_low": 0,
      "vr_high": 1.0899711674166863,
      "governing_vr": 1.0899711674166863,
      "cf_lock_in": false,
      "il_lock_in": true,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 20,
      "natural_frequency_hz": 0.7506493959201758,
      "vr_low": 0,
      "vr_high": 1.0247537311181283,
      "governing_vr": 1.0247537311181283,
      "cf_lock_in": false,
      "il_lock_in": true,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 21,
      "natural_frequency_hz": 0.7966691881966064,
      "vr_low": 0,
      "vr_high": 0.9655585789279127,
      "governing_vr": null,
      "cf_lock_in": false,
      "il_lock_in": false,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 22,
      "natural_frequency_hz": 0.8438303768825707,
      "vr_low": 0,
      "vr_high": 0.911594071870936,
      "governing_vr": null,
      "cf_lock_in": false,
      "il_lock_in": false,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 23,
      "natural_frequency_hz": 0.8921670898204057,
      "vr_low": 0,
      "vr_high": 0.8622048246428998,
      "governing_vr": null,
      "cf_lock_in": false,
      "il_lock_in": false,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 24,
      "natural_frequency_hz": 0.9417116095379018,
      "vr_low": 0,
      "vr_high": 0.8168432473804066,
      "governing_vr": null,
      "cf_lock_in": false,
      "il_lock_in": false,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    },
    {
      "mode": 25,
      "natural_frequency_hz": 0.9924944352942985,
      "vr_low": 0,
      "vr_high": 0.7750479417072739,
      "governing_vr": null,
      "cf_lock_in": false,
      "il_lock_in": false,
      "a_over_d": 0,
      "stress_range_mpa": null,
      "cycles_per_year": null,
      "damage_per_year": null,
      "power_in_length_fraction": 0,
      "power_in_u3": 0
    }
  ]
}
```

Warning: The screen does not clear this riser (escalate). Assess it with a SHEAR7/VIVANA-class detailed VIV analysis.

Warning: The long-riser verdict covers the damage of the dominant mode only; the screen as a whole is escalate.

The screen escalates on T6: modes 1 to 20 pass through the in-line band, which this tool does not assess. On the long-riser path, modes 1 to 5 count at the cut-off 0.1; mode 3 dominates (0.100301 Hz, unit modal stress 6.375 MPa, A/D 0.990) and uses 0.0187 of the allowable damage, a life of 13,404 years against 250 years required. The cross-flow verdict of that mode is the same at 0.05 and 0.20.
