# `hull_resistance_holtrop`

`hull_resistance_holtrop` gives the calm-water resistance of a displacement hull by the Holtrop and Mennen (1982) regression, over a list of speeds in knots: RT = RF (1+k1) + RAPP + RW + RB + RTR + RA in N, where RF and RAPP use the ITTC 1957 friction line, RW is the wave-making resistance, RB the bulb, RTR the immersed transom and RA the model-ship correlation allowance, and the effective power PE = RT V in kW. CB = V/(LWL B T) and CP = CB/CM come from the displacement volume on the waterline length, as in H82. The centre of buoyancy is given aft of 0.5 LWL as a percentage of LWL, positive aft (H82 writes the same point forward, as -0.75 for its example).

We assume the H84 section 2 low-speed limit Fn <= 0.4 applies to the H82 wave resistance formula. Higher speeds return `not established` with a reason. The wetted surface must be positive. Each computed speed requires Re > 100 and log10(Re) > 2 for ITTC friction. With a bulb, the immersion radicand must be positive by more than rounding error. If any of these checks fail, the tool refuses the call.

A bulb centre above 0.6 of the forward draught, a block coefficient above 1 and a transom larger than the midship section are refused. The aft draught (2 T − TF) must be positive and each appendage with positive wetted area requires 1+k2 of at least 1. For each computed speed, the tool warns if no single ship type in Gaafer (2021), p. 4 covers CP, L/B, B/T and Fn together. The separate Cstern warning uses the span of the stern parameters −10, 0 and +10 from H82 p. 166. Sea water is 1025 kg/m3 with kinematic viscosity 1.1892e-6 m2/s. Added resistance in waves and wind, shallow water, the propulsion factors and the delivered power are not established. The engine is digitalmodel `naval_architecture.holtrop_mennen.hull_resistance_holtrop`; the KCS and DTMB 5415 towing-tank benchmarks are not established (digitalmodel #7715). The example is the numerical example of H82, p. 170.

Prompt:

> A ship has a 205 m waterline length, 32 m beam, a draught of 10 m fore and aft and a displacement volume of 37,500 cubic metres. Its midship coefficient is 0.98, its waterplane coefficient 0.75, and its centre of buoyancy lies 0.75 % of the length aft of midships. The stern shape coefficient is 10. The bulb has 20 square metres of transverse area centred 4 m above the keel, the immersed transom is 16 square metres and the appendages are 50 square metres with a form factor of 1.5. Give the calm-water resistance and effective power at 15, 20 and 25 knots by Holtrop and Mennen.

Arguments:

```json
{
  "length_waterline_m": 205,
  "beam_m": 32,
  "draft_m": 10,
  "draft_forward_m": 10,
  "displacement_volume_m3": 37500,
  "midship_coefficient": 0.98,
  "waterplane_coefficient": 0.75,
  "lcb_aft_percent_lwl": 0.75,
  "stern_shape_cstern": 10,
  "bulb_transverse_area_m2": 20,
  "bulb_centre_height_m": 4,
  "transom_area_m2": 16,
  "appendage_areas_m2": [
    50
  ],
  "appendage_form_factors": [
    1.5
  ],
  "speeds_knots": [
    15,
    20,
    25
  ]
}
```

Result:

```json
{
  "block_coefficient": 0.5716463414634146,
  "prismatic_coefficient": 0.583312593330015,
  "wetted_surface_m2": 7381.449071891533,
  "form_factor_1_plus_k1": 1.1564442458540853,
  "correlation_allowance": 0.000352499334768404,
  "by_speed": [
    {
      "speed_knots": 15,
      "speed_m_s": 7.716666666666667,
      "froude_number": 0.1721045976388692,
      "status": "computed",
      "rf_n": 332902.54370587104,
      "rapp_n": 3382.491775634812,
      "rw_n": 12317.105047185372,
      "rb_n": 24.592421805182763,
      "rtr_n": 33988.90905523388,
      "ra_n": 79405.99287246936,
      "rt_n": 514102.3222711713,
      "pe_kw": 3967.156253525872
    },
    {
      "speed_knots": 20,
      "speed_m_s": 10.28888888888889,
      "froude_number": 0.22947279685182562,
      "status": "computed",
      "rf_n": 571601.552650379,
      "rapp_n": 5807.818496239079,
      "rw_n": 118087.43341078918,
      "rb_n": 37.746904580339844,
      "rtr_n": 22695.494715286884,
      "ra_n": 141166.20955105664,
      "rt_n": 948820.0295617438,
      "pe_kw": 9762.303859713053
    },
    {
      "speed_knots": 25,
      "speed_m_s": 12.861111111111112,
      "froude_number": 0.28684099606478203,
      "status": "computed",
      "rf_n": 869717.4980913263,
      "rapp_n": 8836.857332693658,
      "rw_n": 556952.5080080323,
      "rb_n": 49.18771576992078,
      "rtr_n": 0,
      "ra_n": 220572.20242352603,
      "rt_n": 1792190.5516663478,
      "pe_kw": 23049.56181726442
    }
  ]
}
```

| V [kn] | Fn | RF [kN] | RW [kN] | RT [kN] | PE [kW] |
|---|---|---|---|---|---|
| 15 | 0.172 | 332.90 | 12.32 | 514.10 | 3967 |
| 20 | 0.229 | 571.60 | 118.09 | 948.82 | 9762 |
| 25 | 0.287 | 869.72 | 556.95 | 1792.19 | 23050 |

Table: resistance of the H82 ship by speed, rounded from the result above.

At 25 knots (Fn 0.287), the wetted surface is 7381.45 m2 and 1+k1 is 1.156. The example fits the container ship and destroyer limits. The following differences use the unrounded results and the printed H82 p. 170 values. RT and PE agree within 0.1 %.

| Quantity | H82 | Computed | Difference |
|---|---:|---:|---:|
| RF [kN] | 869.63 | 869.7175 | +0.0101 % |
| RAPP [kN] | 8.83 | 8.8369 | +0.0777 % |
| RW [kN] | 557.11 | 556.9525 | -0.0283 % |
| RB [kN] | 0.049 | 0.049188 | +0.3831 % |
| RTR [kN] | 0 | 0 | 0 kN |
| RA [kN] | 221.98 | 220.5722 | -0.6342 % |
| RT [kN] | 1793.26 | 1792.1906 | -0.0596 % |
| PE [kW] | 23063 | 23049.5618 | -0.0583 % |
