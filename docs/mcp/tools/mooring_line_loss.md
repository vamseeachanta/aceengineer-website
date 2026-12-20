# `mooring_line_loss`

`mooring_line_loss` screens a spread mooring of chain and polyester lines, intact and with each single line removed. Each line is an elastic multi-segment catenary (Jonkman 2007; Irvine 1981) with its grounded part on a frictionless bed; anchors are placed so each line carries its pretension at zero offset. It returns the quasi-static surge and sway offset, the tensions and smallest safety factor (MBL over the largest segment tension) of every line, the 2x2 stiffness, the worst line to lose found from every case, and the signed clearance of each line below given hull points (negative means contact). The transient overshoot after a line breaks is not included. At most 12 lines, so that a call ends within 5 s. Forces are in kN. The tool is for screening and approves no design. Port of digitalmodel `spread_mooring_screen.screen`.

Prompt, with invented values:

> Four chain lines, 1000 m long, 1.5 kN/m in water, EA 700,000 kN and MBL 8000 kN, run in four directions at right angles from fairleads 30 m off the centre and a little below the surface, in 200 m of water, each with 1000 kN pretension. A steady 400 kN load pushes at a heading of 0 degrees, along the first line. Which line is the worst to lose?

Arguments:

```json
{
  "depth_m": 200,
  "lines": [
    {
      "xyz_m": [
        30,
        0,
        -10
      ],
      "pre_kn": 1000,
      "segs": [
        [
          1000,
          1.5,
          700000,
          8000
        ]
      ]
    },
    {
      "xyz_m": [
        0,
        30,
        -10
      ],
      "pre_kn": 1000,
      "segs": [
        [
          1000,
          1.5,
          700000,
          8000
        ]
      ]
    },
    {
      "xyz_m": [
        -30,
        0,
        -10
      ],
      "pre_kn": 1000,
      "segs": [
        [
          1000,
          1.5,
          700000,
          8000
        ]
      ]
    },
    {
      "xyz_m": [
        0,
        -30,
        -10
      ],
      "pre_kn": 1000,
      "segs": [
        [
          1000,
          1.5,
          700000,
          8000
        ]
      ]
    }
  ],
  "load_kn": 400,
  "load_deg": 0
}
```

Result:

```json
{
  "worst_line_to_lose": "L3",
  "worst_case_min_safety_factor": 5.260011404078899,
  "largest_offset_line_lost": "L3",
  "largest_offset_m": 155.32720181775483,
  "intact_stiffness_along_load_kn_per_m": 63.015331029419904,
  "anchors_m": [
    [
      977.6412970709606,
      0
    ],
    [
      5.80262940598899e-14,
      977.6412970709606
    ],
    [
      -977.6412970709606,
      1.160525881197798e-13
    ],
    [
      5.80262940598899e-14,
      -977.6412970709606
    ]
  ],
  "intact": {
    "removed_line": null,
    "offset_m": 6.654045496099515,
    "offset_x_m": 6.654045496099515,
    "offset_y_m": 9.900155562904541e-15,
    "stiffness_kn_per_m": [
      [
        63.015331029419904,
        5.820766091346741e-13
      ],
      [
        0,
        58.8159020825813
      ]
    ],
    "min_safety_factor": 6.514026312593981,
    "governing_line": "L3",
    "lines": [
      {
        "line": "L1",
        "fairlead_tension_kn": 838.332461118239,
        "horizontal_tension_kn": 553.615540621762,
        "anchor_tension_kn": 553.615540621762,
        "grounded_length_m": 580.3116772616252,
        "slack": false,
        "min_safety_factor": 9.542753467197155,
        "governing_segment": "segment 1"
      },
      {
        "line": "L2",
        "fairlead_tension_kn": 1000.6679362161849,
        "horizontal_tension_kn": 716.0169761430409,
        "anchor_tension_kn": 716.0169761430409,
        "grounded_length_m": 533.9737687658751,
        "slack": false,
        "min_safety_factor": 7.9946600769984855,
        "governing_segment": "segment 1"
      },
      {
        "line": "L3",
        "fairlead_tension_kn": 1228.1190796747462,
        "horizontal_tension_kn": 943.5604868757955,
        "anchor_tension_kn": 943.5604868757955,
        "grounded_length_m": 475.92617930174197,
        "slack": false,
        "min_safety_factor": 6.514026312593981,
        "governing_segment": "segment 1"
      },
      {
        "line": "L4",
        "fairlead_tension_kn": 1000.6679362161849,
        "horizontal_tension_kn": 716.0169761430409,
        "anchor_tension_kn": 716.0169761430409,
        "grounded_length_m": 533.9737687658751,
        "slack": false,
        "min_safety_factor": 7.9946600769984855,
        "governing_segment": "segment 1"
      }
    ]
  },
  "line_removed": [
    {
      "removed_line": "L1",
      "offset_m": 14.248808600097963,
      "offset_x_m": -14.248808600097963,
      "offset_y_m": 4.022012212121333e-15,
      "stiffness_kn_per_m": [
        [
          16.14755858351593,
          0
        ],
        [
          0,
          57.9286700432864
        ]
      ],
      "min_safety_factor": 7.975520660334832,
      "governing_line": "L2",
      "lines": [
        {
          "line": "L2",
          "fairlead_tension_kn": 1003.0693092912308,
          "horizontal_tension_kn": 718.419324727836,
          "anchor_tension_kn": 718.419324727836,
          "grounded_length_m": 533.3229938766419,
          "slack": false,
          "min_safety_factor": 7.975520660334832,
          "governing_segment": "segment 1"
        },
        {
          "line": "L3",
          "fairlead_tension_kn": 706.3725378944512,
          "horizontal_tension_kn": 421.6019764321078,
          "anchor_tension_kn": 421.6019764321078,
          "grounded_length_m": 622.161741975933,
          "slack": false,
          "min_safety_factor": 11.325468603077814,
          "governing_segment": "segment 1"
        },
        {
          "line": "L4",
          "fairlead_tension_kn": 1003.0693092912308,
          "horizontal_tension_kn": 718.419324727836,
          "anchor_tension_kn": 718.419324727836,
          "grounded_length_m": 533.3229938766419,
          "slack": false,
          "min_safety_factor": 7.975520660334832,
          "governing_segment": "segment 1"
        }
      ]
    },
    {
      "removed_line": "L2",
      "offset_m": 60.252124833040966,
      "offset_x_m": 6.21029690336553,
      "offset_y_m": -59.93121690128109,
      "stiffness_kn_per_m": [
        [
          67.29065137550177,
          -1.2722726968623466
        ],
        [
          -1.2722752511798172,
          5.0352942129060105
        ]
      ],
      "min_safety_factor": 6.204613069977072,
      "governing_line": "L3",
      "lines": [
        {
          "line": "L1",
          "fairlead_tension_kn": 889.4794648372338,
          "horizontal_tension_kn": 604.7833299194097,
          "anchor_tension_kn": 604.7833299194097,
          "grounded_length_m": 565.1764893309664,
          "slack": false,
          "min_safety_factor": 8.994024388706853,
          "governing_segment": "segment 1"
        },
        {
          "line": "L3",
          "fairlead_tension_kn": 1289.3632382509813,
          "horizontal_tension_kn": 1004.8295062677583,
          "anchor_tension_kn": 1004.8295062677583,
          "grounded_length_m": 461.36995855256396,
          "slack": false,
          "min_safety_factor": 6.204613069977072,
          "governing_segment": "segment 1"
        },
        {
          "line": "L4",
          "fairlead_tension_kn": 386.33571886721035,
          "horizontal_tension_kn": 101.43498046168807,
          "anchor_tension_kn": 101.43498046168807,
          "grounded_length_m": 751.4788339786451,
          "slack": false,
          "min_safety_factor": 20.707378607023717,
          "governing_segment": "segment 1"
        }
      ]
    },
    {
      "removed_line": "L3",
      "offset_m": 155.32720181775483,
      "offset_x_m": 155.32720181775483,
      "offset_y_m": 0,
      "stiffness_kn_per_m": [
        [
          5.545681231592316,
          0
        ],
        [
          0,
          113.14057092202827
        ]
      ],
      "min_safety_factor": 5.260011404078899,
      "governing_line": "L2",
      "lines": [
        {
          "line": "L1",
          "fairlead_tension_kn": 284.9420073399601,
          "horizontal_tension_kn": 0.0000015,
          "anchor_tension_kn": 0.0000015,
          "grounded_length_m": 810.0386617733599,
          "slack": true,
          "min_safety_factor": 28.075888405093313,
          "governing_segment": "segment 1"
        },
        {
          "line": "L2",
          "fairlead_tension_kn": 1520.909250081923,
          "horizontal_tension_kn": 1236.4694702220613,
          "anchor_tension_kn": 1236.4694702220613,
          "grounded_length_m": 409.5921574619299,
          "slack": false,
          "min_safety_factor": 5.260011404078899,
          "governing_segment": "segment 1"
        },
        {
          "line": "L4",
          "fairlead_tension_kn": 1520.909250081923,
          "horizontal_tension_kn": 1236.4694702220613,
          "anchor_tension_kn": 1236.4694702220613,
          "grounded_length_m": 409.5921574619299,
          "slack": false,
          "min_safety_factor": 5.260011404078899,
          "governing_segment": "segment 1"
        }
      ]
    },
    {
      "removed_line": "L4",
      "offset_m": 60.25212483304103,
      "offset_x_m": 6.210296903365532,
      "offset_y_m": 59.931216901281154,
      "stiffness_kn_per_m": [
        [
          67.29065137550235,
          1.2722726968466305
        ],
        [
          1.2722752511799627,
          5.035294212909066
        ]
      ],
      "min_safety_factor": 6.204613069977072,
      "governing_line": "L3",
      "lines": [
        {
          "line": "L1",
          "fairlead_tension_kn": 889.4794648372338,
          "horizontal_tension_kn": 604.7833299194097,
          "anchor_tension_kn": 604.7833299194097,
          "grounded_length_m": 565.1764893309664,
          "slack": false,
          "min_safety_factor": 8.994024388706853,
          "governing_segment": "segment 1"
        },
        {
          "line": "L2",
          "fairlead_tension_kn": 386.33571886721035,
          "horizontal_tension_kn": 101.43498046168807,
          "anchor_tension_kn": 101.43498046168807,
          "grounded_length_m": 751.4788339786451,
          "slack": false,
          "min_safety_factor": 20.707378607023717,
          "governing_segment": "segment 1"
        },
        {
          "line": "L3",
          "fairlead_tension_kn": 1289.3632382509813,
          "horizontal_tension_kn": 1004.8295062677583,
          "anchor_tension_kn": 1004.8295062677583,
          "grounded_length_m": 461.36995855256396,
          "slack": false,
          "min_safety_factor": 6.204613069977072,
          "governing_segment": "segment 1"
        }
      ]
    }
  ]
}
```
