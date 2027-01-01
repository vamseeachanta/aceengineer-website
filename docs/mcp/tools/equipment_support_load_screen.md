# `equipment_support_load_screen`

`equipment_support_load_screen` screens equipment carried on two parallel simply supported steel beams. The equipment weight D is a centred patch of length a on each beam, and the factored lateral force H acts across the beams at the centre-of-gravity height h, adding H h / B to one beam and taking it from the other. The lateral force is the seismic Fp of ASCE 7-16 Eq. 13.3-1 to 13.3-3 (with z / h given as attachment_height_ratio and capped at 1 (13.3.1, assumed), the nominal wind force of Eq. 29.4-1 with qz from Eq. 26.10-1 (Kzt = Ke = 1.0, G = 0.85) with a minimum of 16 psf on the projected area under 29.7, or both. For each ASD combination, 2.4.1 (1), (5) and (7) and 2.4.5 (8) and (10), the heavier beam carries P = kD D / 2 + H h / B, M = P (2 L - a) / 8 and end reactions P / 2; the largest moment governs, and a negative reaction is reported as uplift. The required plastic modulus is Zx = Omega_b M / Fy with Omega_b = 1.67 (AISC 360-16 F1, F2.1), and the three lightest W-shapes that are compact by Table B4.1b cases 10 and 15 and carry it are shortlisted from the 10 shapes held. It is a port of digitalmodel `structural.equipment_support.equipment_support_load_screen`, part of digitalmodel issue 8061. Not checked: lateral-torsional buckling (Lb <= Lp is assumed), beam self-weight and shear, and anchor design to ASCE 7-16 13.4. The inputs below are a synthetic skid chosen for hand arithmetic.

Prompt:

> A 100 kN skid with a 2 m by 1.5 m footprint sits on two simply supported beams of 4 m span, 1.5 m apart, at grade (z / h = 0). SDS is 1.0 g, ap 1.0, Rp 2.5 and Ip 1.0; the wind speed is 0 (no wind case) and its centre of gravity is 1 m above the beam top. Which combination governs, and which W-shapes carry it?

Arguments:

```json
{
  "equipment_weight_kn": 100,
  "footprint_length_m": 2,
  "beam_spacing_m": 1.5,
  "span_m": 4,
  "sds": 1,
  "importance_factor": 1,
  "wind_speed_ms": 0,
  "attachment_height_ratio": 0,
  "ap": 1,
  "rp": 2.5,
  "cg_height_m": 1
}
```

Result:

```json
{
  "governing_combination": "ASCE 7-16 2.4.5 (8): (1.0 + 0.14 SDS) D + 0.7 Eh",
  "governing_beam_load_kn": 71,
  "governing_beam_moment_knm": 53.25,
  "governing_max_reaction_kn": 35.5,
  "governing_min_reaction_kn": 21.500000000000004,
  "uplift": false,
  "combinations": [
    {
      "combination": "ASCE 7-16 2.4.1 (1): D",
      "lateral_kn": 0,
      "beam_load_kn": 50,
      "light_beam_load_kn": 50,
      "beam_moment_knm": 37.5,
      "max_reaction_kn": 25,
      "min_reaction_kn": 25,
      "horizontal_per_support_kn": 0
    },
    {
      "combination": "ASCE 7-16 2.4.5 (8): (1.0 + 0.14 SDS) D + 0.7 Eh",
      "lateral_kn": 21,
      "beam_load_kn": 71,
      "light_beam_load_kn": 43.00000000000001,
      "beam_moment_knm": 53.25,
      "max_reaction_kn": 35.5,
      "min_reaction_kn": 21.500000000000004,
      "horizontal_per_support_kn": 5.25
    },
    {
      "combination": "ASCE 7-16 2.4.5 (10): (0.6 - 0.14 SDS) D + 0.7 Eh",
      "lateral_kn": 21,
      "beam_load_kn": 37,
      "light_beam_load_kn": 9,
      "beam_moment_knm": 27.75,
      "max_reaction_kn": 18.5,
      "min_reaction_kn": 4.5,
      "horizontal_per_support_kn": 5.25
    }
  ],
  "seismic_fp_kn": 30,
  "seismic_fp_governing": "Eq. 13.3-3 (lower bound)",
  "seismic_fv_kn": 20,
  "wind_qz_kpa": null,
  "wind_force_kn": null,
  "required_zx_in3": 15.741493927164965,
  "fy_ksi": 50,
  "omega_b": 1.67,
  "flange_limit": 9.151611879882145,
  "web_limit": 90.55279123251806,
  "shortlist": [
    {
      "designation": "W14x22",
      "weight_lb_per_ft": 22,
      "zx_in3": 33.2,
      "flange_ratio": 7.462686567164178,
      "web_ratio": 53.17391304347825,
      "utilisation": 0.47414138334834227
    },
    {
      "designation": "W21x44",
      "weight_lb_per_ft": 44,
      "zx_in3": 95.4,
      "flange_ratio": 7.222222222222222,
      "web_ratio": 53.71428571428572,
      "utilisation": 0.16500517743359502
    },
    {
      "designation": "W14x48",
      "weight_lb_per_ft": 48,
      "zx_in3": 78.4,
      "flange_ratio": 6.7478991596638656,
      "web_ratio": 33.58823529411765,
      "utilisation": 0.20078436131587965
    }
  ],
  "noncompact_excluded": [
    "W14x90",
    "W12x65",
    "W8x31",
    "W6x15"
  ],
  "not_established": [
    "lateral-torsional buckling (Lb <= Lp assumed)",
    "beam self-weight and shear",
    "anchor design (ASCE 7-16 13.4)"
  ]
}
```

Fp = 0.4 x 1.0 x 1.0 x 100 / 2.5 = 16 kN is below the Eq. 13.3-3 lower bound 0.3 x 1.0 x 1.0 x 100 = 30 kN, so Fp = 30 kN. Under 2.4.5 (8) the heavier beam carries 1.14 x 100 / 2 + 0.7 x 30 x 1.0 / 1.5 = 57 + 14 = 71 kN, so M = 71 x (2 x 4 - 2) / 8 = 53.25 kN m, which governs over D alone (37.5 kN m). Zx required = 1.67 x 53.25 kN m / 50 ksi = 15.74 in³. W14x22 (Zx 33.2 in³) is the lightest compact shape that carries it; W14x90, W12x65 and W8x31 are excluded as noncompact at 50 ksi (bf / 2tf above 0.38 sqrt(29,000 / 50) = 9.15). The light beam keeps 0.46 x 50 - 14 = 9 kN under 2.4.5 (10), so there is no uplift.
