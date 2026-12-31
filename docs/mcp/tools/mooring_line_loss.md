# `mooring_line_loss`

**Loss of L3 governs this four-line example.** Under a steady 400 kN load the intact offset is 6.654 m. Losing L3 increases the offset to 155.327 m. L2 and L4 then carry 1,520.909 kN each at the fairlead, giving a minimum static safety factor of 5.260. Check transient loads, offset limits and the required safety factors separately.

## Method and units

Use 3 to 12 lines in 10 to 3,000 m of water. Number them L1 onwards in input order. Give fairlead and optional hull coordinates as x, y, z in metres, with z positive upwards from still water. Fairleads must be above the bed and at or below the surface. The load points in the direction of its heading. Angles run anticlockwise from +x in degrees. Without an azimuth, a line runs radially outwards. A centre fairlead needs an explicit azimuth.

For each line supply the fairlead pretension in kN and 1 to 5 segments from anchor to fairlead. Each tuple gives unstretched length in m, submerged weight in kN/m, axial stiffness EA in kN and minimum breaking load (MBL) in kN. All four must be positive. Segment maxima are 10,000 m, 20 kN/m, 100,000,000 kN and 100,000 kN respectively.

The solver places anchors at the specified pretensions. Each suspended segment follows the elastic catenary in [Jonkman (2007), NREL/TP-500-41958, equations (2-35) and (2-37)](https://docs.nlr.gov/docs/fy08osti/41958.pdf#page=63) with zero seabed friction. The horizontal component H is constant. The vertical component increases by the suspended weight. The solver balances the applied load against all horizontal tensions in surge and sway, first intact and then with each line removed. The 2 × 2 stiffness matrix in kN/m is the negative derivative of line force with respect to offset, evaluated at ±0.05 m. Its first index gives force direction and its second gives displacement direction.

The lowest ratio of segment MBL to its maximum end tension governs. The largest offset can occur after a different loss. When values tie within 1e-9 relative, the first line in input order supplies the label. The reported extrema retain their full precision. Clearance at up to four hull points is hull elevation minus interpolated line elevation in the vertical plane of the line. A negative value indicates possible interference. Check the transverse distance too. Slack lines and points outside the horizontal span have no clearance result.

## Limits

This quasi-static screen assumes sinking segments, linear elasticity and a flat, frictionless bed. It excludes vessel rotation, heave, direct wave and current forces on lines and the transient overshoot after a break. Check peak loads with a time-domain analysis. No design approval or code acceptance is implied.

## Worked example

Prompt:

> Four identical 1000 m chain lines start at fairleads 30 m from the centre and ten metres below still water in 200 m water depth. They run along +x, +y, −x and −y. Each has 1.5 kN/m submerged weight, 700,000 kN EA, 8000 kN MBL and 1000 kN pretension. A steady 400 kN load acts at 0 degrees. Find the worst line to lose.

Arguments:

```json
{
  "water_depth_m": 200,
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
    {
      "anchor_x_m": 977.6412970709606,
      "anchor_y_m": 0.0
    },
    {
      "anchor_x_m": 5.80262940598899e-14,
      "anchor_y_m": 977.6412970709606
    },
    {
      "anchor_x_m": -977.6412970709606,
      "anchor_y_m": 1.160525881197798e-13
    },
    {
      "anchor_x_m": 5.80262940598899e-14,
      "anchor_y_m": -977.6412970709606
    }
  ],
  "intact": {
    "removed_line": null,
    "offset_m": 6.654045496099515,
    "offset_x_m": 6.654045496099515,
    "offset_y_m": 0,
    "stiffness_kn_per_m": {
      "k_xx": 63.015331029419904,
      "k_xy": 5.820766091346741e-13,
      "k_yx": -0.0,
      "k_yy": 58.8159020825813
    },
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
      "offset_y_m": 0,
      "stiffness_kn_per_m": {
        "k_xx": 16.14755858351593,
        "k_xy": -0.0,
        "k_yx": -0.0,
        "k_yy": 57.9286700432864
      },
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
      "stiffness_kn_per_m": {
        "k_xx": 67.29065137550177,
        "k_xy": -1.2722726968623466,
        "k_yx": -1.2722752511798172,
        "k_yy": 5.0352942129060105
      },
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
      "offset_y_m": 0.0,
      "stiffness_kn_per_m": {
        "k_xx": 5.545681231592316,
        "k_xy": -0.0,
        "k_yx": -0.0,
        "k_yy": 113.14057092202827
      },
      "min_safety_factor": 5.260011404078899,
      "governing_line": "L2",
      "lines": [
        {
          "line": "L1",
          "fairlead_tension_kn": 284.9420073399601,
          "horizontal_tension_kn": 1.5e-06,
          "anchor_tension_kn": 1.5e-06,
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
      "stiffness_kn_per_m": {
        "k_xx": 67.29065137550235,
        "k_xy": 1.2722726968466305,
        "k_yx": 1.2722752511799627,
        "k_yy": 5.035294212909066
      },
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

## Hand check

For a partly grounded chain, the 190 m rise gives `w z = T − H + (T² − H²)/(2 EA)`. At T = 1,000 kN, H = 715.349 kN. The suspended length `s = sqrt(T² − H²)/w` is 465.845 m. The anchor span `L (1 + H/EA) − s + (H/w) asinh(w s/H)` is 947.641 m.

Mirror symmetry gives zero sway intact and after either axial line is lost. At 6.654 m surge the horizontal restoring force is 943.560 − 553.616 + 10.055 ≈ 400 kN. After L3 breaks, L1 is slack. At 155.327 m surge each transverse line contributes about 200 kN along −x. Its fairlead tension gives 8,000 / 1,520.909 = 5.260.

## Continual improvement

Compare offsets and peak tensions with measured line-break trials when public data become available.
