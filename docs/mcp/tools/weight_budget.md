# `weight_budget`

`weight_budget` rolls up a list of weight items into the total weight and centre of gravity, the weight and centre of each SWBS or SFI group with its share of the total, and the margin against a displacement the user gives. Each item has a weight, a centre (VCG above the keel, LCG and TCG) and a status (estimated, calculated or weighed). The growth allowance is given per status, as in digitalmodel: a weight fraction added at the item centre and a VCG allowance added to the item VCG. The tool holds no growth values. It is a port of digitalmodel `naval_architecture.weight_control.rollup` for one revision. It does not estimate a weight from main dimensions: every weight is an input. It is a screening budget and approves no design. The inputs below are invented.

The result carries `semisub_stability_arguments` (weight with growth, VCG as `kg_m`, LCG). Pass them to `semisub_stability` together with the hull geometry, and nothing is retyped. They fit only when the items use the axes of that tool: z up from the keel and x from the centre of the column pattern. semisub_stability takes the weight without ballast and reads no TCG.

Prompt:

> Roll up the weight budget of an invented semisubmersible in SFI groups, on the axes of the semisub_stability tool: pontoons and columns (group 21, calculated) 8,000 t at VCG 12 m, LCG 0 m; deck box (26, calculated) 5,000 t at 38 m, 0 m; drilling package (41, estimated) 3,000 t at 44 m, LCG 4 m; living quarters (51, estimated) 1,500 t at 42 m, LCG -4 m; thrusters and engines (61, weighed) 1,200 t at 5 m, 0 m; piping and cables (81, estimated) 2,000 t at 25 m, 0 m. Growth is 0.1 of the weight and 0.3 m for estimated items, 0.05 and 0.1 m for calculated items, and 0 for weighed items. Give the margin against a displacement of 24,000 t, then check the stability with semisub_stability.

Arguments:

```json
{
  "scheme": "SFI",
  "items": [
    {
      "id": "pontoons and columns",
      "group": "21",
      "status": "calculated",
      "item_mass_t": 8000,
      "vcg_m": 12,
      "lcg_m": 0
    },
    {
      "id": "deck box",
      "group": "26",
      "status": "calculated",
      "item_mass_t": 5000,
      "vcg_m": 38,
      "lcg_m": 0
    },
    {
      "id": "drilling package",
      "group": "41",
      "status": "estimated",
      "item_mass_t": 3000,
      "vcg_m": 44,
      "lcg_m": 4
    },
    {
      "id": "living quarters",
      "group": "51",
      "status": "estimated",
      "item_mass_t": 1500,
      "vcg_m": 42,
      "lcg_m": -4
    },
    {
      "id": "thrusters and engines",
      "group": "61",
      "status": "weighed",
      "item_mass_t": 1200,
      "vcg_m": 5,
      "lcg_m": 0
    },
    {
      "id": "piping and cables",
      "group": "81",
      "status": "estimated",
      "item_mass_t": 2000,
      "vcg_m": 25,
      "lcg_m": 0
    }
  ],
  "growth": {
    "estimated": {
      "weight_fraction": 0.1,
      "vcg_allowance_m": 0.3
    },
    "calculated": {
      "weight_fraction": 0.05,
      "vcg_allowance_m": 0.1
    },
    "weighed": {
      "weight_fraction": 0,
      "vcg_allowance_m": 0
    }
  },
  "displacement_t": 24000
}
```

Result:

```json
{
  "margined_weight_t": 22000,
  "bare_weight_t": 20700,
  "growth_t": 1300,
  "vcg_m": 26.332272727272727,
  "lcg_m": 0.3,
  "tcg_m": 0,
  "bare_vcg_m": 25.942028985507246,
  "bare_lcg_m": 0.2898550724637681,
  "bare_tcg_m": 0,
  "item_count": 6,
  "groups": [
    {
      "group": "2",
      "group_name": "Hull",
      "count": 2,
      "bare_t": 13000,
      "growth_t": 650,
      "margined_t": 13650,
      "bare_vcg_m": 22,
      "bare_lcg_m": 0,
      "bare_tcg_m": 0,
      "vcg_m": 22.1,
      "lcg_m": 0,
      "tcg_m": 0,
      "share_of_total": 0.6204545454545455
    },
    {
      "group": "4",
      "group_name": "Ship equipment",
      "count": 1,
      "bare_t": 3000,
      "growth_t": 300,
      "margined_t": 3300,
      "bare_vcg_m": 44,
      "bare_lcg_m": 4,
      "bare_tcg_m": 0,
      "vcg_m": 44.3,
      "lcg_m": 4,
      "tcg_m": 0,
      "share_of_total": 0.15
    },
    {
      "group": "5",
      "group_name": "Equipment for crew and passengers",
      "count": 1,
      "bare_t": 1500,
      "growth_t": 150,
      "margined_t": 1650,
      "bare_vcg_m": 42,
      "bare_lcg_m": -4,
      "bare_tcg_m": 0,
      "vcg_m": 42.3,
      "lcg_m": -4,
      "tcg_m": 0,
      "share_of_total": 0.075
    },
    {
      "group": "6",
      "group_name": "Machinery main components",
      "count": 1,
      "bare_t": 1200,
      "growth_t": 0,
      "margined_t": 1200,
      "bare_vcg_m": 5,
      "bare_lcg_m": 0,
      "bare_tcg_m": 0,
      "vcg_m": 5,
      "lcg_m": 0,
      "tcg_m": 0,
      "share_of_total": 0.05454545454545454
    },
    {
      "group": "8",
      "group_name": "Ship common systems",
      "count": 1,
      "bare_t": 2000,
      "growth_t": 200,
      "margined_t": 2200,
      "bare_vcg_m": 25,
      "bare_lcg_m": 0,
      "bare_tcg_m": 0,
      "vcg_m": 25.3,
      "lcg_m": 0,
      "tcg_m": 0,
      "share_of_total": 0.1
    }
  ],
  "displacement_t": 24000,
  "displacement_margin_t": 2000,
  "displacement_margin_fraction": 0.08333333333333333,
  "semisub_stability_arguments": {
    "weight_t": 22000,
    "kg_m": 26.332272727272727,
    "lcg_m": 0.3
  }
}
```

The total is 22,000 t at VCG 26.33 m and LCG 0.3 m, 2,000 t below the displacement. With the `semisub_stability` example hull, `{ ...hull, ...semisub_stability_arguments }` gives a positive intact GM.
