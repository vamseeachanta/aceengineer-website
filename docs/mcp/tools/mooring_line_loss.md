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
  "worst_case_min_safety_factor": 5.260011404078914,
  "largest_offset_line_lost": "L3",
  "largest_offset_m": 155.32720181775315,
  "intact_stiffness_along_load_kn_per_m": 63.015331029504885,
  "anchors_m": [
    [
      977.6412970709611,
      0
    ],
    [
      5.802629405988992e-14,
      977.6412970709611
    ],
    [
      -977.6412970709611,
      1.1605258811977984e-13
    ],
    [
      5.802629405988992e-14,
      -977.6412970709611
    ]
  ],
  "intact": {
    "removed_line": null,
    "offset_m": 6.654045496099263,
    "offset_x_m": 6.654045496099263,
    "offset_y_m": 7.92154834022546e-15,
    "stiffness_kn_per_m": [
      [
        63.015331029504885,
        5.820766091346741e-13
      ],
      [
        0,
        58.81590208236477
      ]
    ],
    "min_safety_factor": 6.514026312593886,
    "governing_line": "L3",
    "lines": [
      {
        "line": "L1",
        "fairlead_tension_kn": 838.3324611182503,
        "horizontal_tension_kn": 553.6155406217731,
        "anchor_tension_kn": 553.6155406217731,
        "grounded_length_m": 580.3116772616219,
        "slack": false,
        "min_safety_factor": 9.542753467197027,
        "governing_segment": "segment 1"
      },
      {
        "line": "L2",
        "fairlead_tension_kn": 1000.6679362161819,
        "horizontal_tension_kn": 716.0169761430403,
        "anchor_tension_kn": 716.0169761430403,
        "grounded_length_m": 533.9737687658775,
        "slack": false,
        "min_safety_factor": 7.994660076998509,
        "governing_segment": "segment 1"
      },
      {
        "line": "L3",
        "fairlead_tension_kn": 1228.1190796747642,
        "horizontal_tension_kn": 943.5604868758134,
        "anchor_tension_kn": 943.5604868758134,
        "grounded_length_m": 475.92617930173753,
        "slack": false,
        "min_safety_factor": 6.514026312593886,
        "governing_segment": "segment 1"
      },
      {
        "line": "L4",
        "fairlead_tension_kn": 1000.6679362161819,
        "horizontal_tension_kn": 716.0169761430403,
        "anchor_tension_kn": 716.0169761430403,
        "grounded_length_m": 533.9737687658775,
        "slack": false,
        "min_safety_factor": 7.994660076998509,
        "governing_segment": "segment 1"
      }
    ]
  },
  "line_removed": [
    {
      "removed_line": "L1",
      "offset_m": 14.248808600098341,
      "offset_x_m": -14.248808600098341,
      "offset_y_m": 4.0220122121328184e-15,
      "stiffness_kn_per_m": [
        [
          16.147558583547944,
          0
        ],
        [
          0,
          57.92867004343541
        ]
      ],
      "min_safety_factor": 7.9755206603349285,
      "governing_line": "L2",
      "lines": [
        {
          "line": "L2",
          "fairlead_tension_kn": 1003.0693092912185,
          "horizontal_tension_kn": 718.419324727826,
          "anchor_tension_kn": 718.419324727826,
          "grounded_length_m": 533.3229938766468,
          "slack": false,
          "min_safety_factor": 7.9755206603349285,
          "governing_segment": "segment 1"
        },
        {
          "line": "L3",
          "fairlead_tension_kn": 706.3725378944514,
          "horizontal_tension_kn": 421.60197643210796,
          "anchor_tension_kn": 421.60197643210796,
          "grounded_length_m": 622.1617419759328,
          "slack": false,
          "min_safety_factor": 11.32546860307781,
          "governing_segment": "segment 1"
        },
        {
          "line": "L4",
          "fairlead_tension_kn": 1003.0693092912185,
          "horizontal_tension_kn": 718.419324727826,
          "anchor_tension_kn": 718.419324727826,
          "grounded_length_m": 533.3229938766468,
          "slack": false,
          "min_safety_factor": 7.9755206603349285,
          "governing_segment": "segment 1"
        }
      ]
    },
    {
      "removed_line": "L2",
      "offset_m": 60.25212483304038,
      "offset_x_m": 6.210296903365443,
      "offset_y_m": -59.93121690128051,
      "stiffness_kn_per_m": [
        [
          67.29065137560188,
          -1.2722726969153155
        ],
        [
          -1.2722752511751605,
          5.035294212912558
        ]
      ],
      "min_safety_factor": 6.204613069977009,
      "governing_line": "L3",
      "lines": [
        {
          "line": "L1",
          "fairlead_tension_kn": 889.4794648372412,
          "horizontal_tension_kn": 604.783329919417,
          "anchor_tension_kn": 604.783329919417,
          "grounded_length_m": 565.1764893309642,
          "slack": false,
          "min_safety_factor": 8.994024388706778,
          "governing_segment": "segment 1"
        },
        {
          "line": "L3",
          "fairlead_tension_kn": 1289.3632382509945,
          "horizontal_tension_kn": 1004.8295062677714,
          "anchor_tension_kn": 1004.8295062677714,
          "grounded_length_m": 461.3699585525609,
          "slack": false,
          "min_safety_factor": 6.204613069977009,
          "governing_segment": "segment 1"
        },
        {
          "line": "L4",
          "fairlead_tension_kn": 386.33571886721364,
          "horizontal_tension_kn": 101.43498046169144,
          "anchor_tension_kn": 101.43498046169144,
          "grounded_length_m": 751.4788339786435,
          "slack": false,
          "min_safety_factor": 20.70737860702354,
          "governing_segment": "segment 1"
        }
      ]
    },
    {
      "removed_line": "L3",
      "offset_m": 155.32720181775315,
      "offset_x_m": 155.32720181775315,
      "offset_y_m": 0,
      "stiffness_kn_per_m": [
        [
          5.545681231606286,
          0
        ],
        [
          0,
          113.14057092228904
        ]
      ],
      "min_safety_factor": 5.260011404078914,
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
          "fairlead_tension_kn": 1520.9092500819183,
          "horizontal_tension_kn": 1236.469470222057,
          "anchor_tension_kn": 1236.469470222057,
          "grounded_length_m": 409.5921574619309,
          "slack": false,
          "min_safety_factor": 5.260011404078914,
          "governing_segment": "segment 1"
        },
        {
          "line": "L4",
          "fairlead_tension_kn": 1520.9092500819183,
          "horizontal_tension_kn": 1236.469470222057,
          "anchor_tension_kn": 1236.469470222057,
          "grounded_length_m": 409.5921574619309,
          "slack": false,
          "min_safety_factor": 5.260011404078914,
          "governing_segment": "segment 1"
        }
      ]
    },
    {
      "removed_line": "L4",
      "offset_m": 60.25212483304044,
      "offset_x_m": 6.210296903365459,
      "offset_y_m": 59.93121690128057,
      "stiffness_kn_per_m": [
        [
          67.29065137556637,
          1.2722726969153155
        ],
        [
          1.2722752511772706,
          5.035294212910376
        ]
      ],
      "min_safety_factor": 6.204613069977009,
      "governing_line": "L3",
      "lines": [
        {
          "line": "L1",
          "fairlead_tension_kn": 889.4794648372412,
          "horizontal_tension_kn": 604.783329919417,
          "anchor_tension_kn": 604.783329919417,
          "grounded_length_m": 565.1764893309642,
          "slack": false,
          "min_safety_factor": 8.994024388706778,
          "governing_segment": "segment 1"
        },
        {
          "line": "L2",
          "fairlead_tension_kn": 386.33571886721364,
          "horizontal_tension_kn": 101.43498046169144,
          "anchor_tension_kn": 101.43498046169144,
          "grounded_length_m": 751.4788339786435,
          "slack": false,
          "min_safety_factor": 20.70737860702354,
          "governing_segment": "segment 1"
        },
        {
          "line": "L3",
          "fairlead_tension_kn": 1289.3632382509945,
          "horizontal_tension_kn": 1004.8295062677714,
          "anchor_tension_kn": 1004.8295062677714,
          "grounded_length_m": 461.3699585525609,
          "slack": false,
          "min_safety_factor": 6.204613069977009,
          "governing_segment": "segment 1"
        }
      ]
    }
  ]
}
```
