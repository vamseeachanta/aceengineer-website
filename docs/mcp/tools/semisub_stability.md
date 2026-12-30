# `semisub_stability`

`semisub_stability` screens a four-column semisubmersible on a ring or twin pontoons from its main dimensions. It returns the intact displacement, KB, BM and GM with the free-surface correction of slack tanks, the ballast needed for the draft against the usable tank volume with the worst tank unavailable, and, for each listed compartment, the heel, draft and damaged GM solved at the actual heel by lost buoyancy beside the small-angle value. It is a screening tool: it approves no design and applies no class rule. The inputs below are invented.

Prompt:

> An invented semisubmersible has four 12 m by 12 m columns at 60 m by 60 m centres, 36 m high, on a ring pontoon 12 m wide and 8 m high. It floats at a draft of 20 m with 23000 t at KG 24 m and LCG 0 m before ballast, and has eight pontoon tanks; the port pontoon void at mid-length floods. What are the GM, the ballast margin with one tank unavailable, and the flooded heel?

Arguments:

```json
{
  "pontoon": "ring",
  "columns_m": [
    12,
    12,
    60,
    60,
    36
  ],
  "pontoon_m": [
    12,
    8
  ],
  "draft_m": 20,
  "weight_t": 23000,
  "kg_m": 24,
  "lcg_m": 0,
  "tanks": [
    {
      "box_m": [
        -35,
        -19,
        24.5,
        35.5,
        0.5,
        7.5
      ],
      "usable_fraction": 0.98
    },
    {
      "box_m": [
        -17,
        -1,
        24.5,
        35.5,
        0.5,
        7.5
      ],
      "usable_fraction": 0.98
    },
    {
      "box_m": [
        1,
        17,
        24.5,
        35.5,
        0.5,
        7.5
      ],
      "usable_fraction": 0.98
    },
    {
      "box_m": [
        19,
        35,
        24.5,
        35.5,
        0.5,
        7.5
      ],
      "usable_fraction": 0.98
    },
    {
      "box_m": [
        -35,
        -19,
        -35.5,
        -24.5,
        0.5,
        7.5
      ],
      "usable_fraction": 0.98
    },
    {
      "box_m": [
        -17,
        -1,
        -35.5,
        -24.5,
        0.5,
        7.5
      ],
      "usable_fraction": 0.98
    },
    {
      "box_m": [
        1,
        17,
        -35.5,
        -24.5,
        0.5,
        7.5
      ],
      "usable_fraction": 0.98
    },
    {
      "box_m": [
        19,
        35,
        -35.5,
        -24.5,
        0.5,
        7.5
      ],
      "usable_fraction": 0.98
    }
  ],
  "compartments": [
    {
      "box_m": [
        -1,
        1,
        24,
        36,
        0,
        8
      ],
      "permeability": 0.95
    }
  ]
}
```

Result:

```json
{
  "intact": {
    "displacement_t": 30700.799999999996,
    "volume_m3": 29952,
    "waterplane_area_m2": 576,
    "kb_m": 6.307692307692308,
    "lcb_m": 0,
    "bm_trans_m": 17.53846153846154,
    "bm_long_m": 17.53846153846154,
    "kg_m": 18.774619132107237,
    "free_surface_correction_m": 0.474002849002849,
    "free_surface_correction_long_m": 1.002849002849003,
    "gm_trans_m": 4.597531865043763,
    "gm_long_m": 4.068685711197609,
    "assumptions": [
      "Displacement from the level waterline at draft_m; GM and BM at the solved waterplane, trimmed when G is off the column centre; G on the centreline; ballast in all tanks to the same fraction of usable height."
    ]
  },
  "ballast": {
    "required_t": 7700.799999999996,
    "usable_t": 9900.351999999999,
    "worst_unavailable_tank": "tank 1",
    "usable_with_one_unavailable_t": 8662.807999999999,
    "margin_with_one_unavailable_t": 962.0080000000034,
    "fill_fraction": 0.7778309296477536,
    "sufficient_with_one_unavailable": true,
    "ballast_kg_m": 3.1679600886917947,
    "ballast_lcg_m": 4.724156979913405e-16,
    "ballast_tcg_m": 0,
    "assumptions": [
      "Water needed = displacement at draft_m - weight_t; each tank in turn taken as unavailable; sea water 1.025 t/m3."
    ]
  },
  "flooded": [
    {
      "compartment": "compartment 1",
      "permeability": 0.95,
      "equilibrium_heel_deg": -2.2216952740969065,
      "draft_m": 20.316666666666674,
      "trim_by_stern_m": 0,
      "gm_damaged_m": 4.739089447913113,
      "flooded_volume_m3": 182.39999999999998,
      "small_angle_heel_deg": 2.2279330289286383,
      "small_angle_differs_more_than_5pct": false,
      "swept_to_deg": 30,
      "note": "the small-angle heel is within 5 % of the solved heel"
    }
  ],
  "notes": []
}
```
