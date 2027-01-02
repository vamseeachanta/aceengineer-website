# `find_tool`

`find_tool` ranks up to three Deckhand tools for a job described in plain words. Each match gives the tool name and title, its rank and score, the inputs the tool needs with their units, and a one-line reason naming the job words that matched and the catalogue field each matched in. The ranking is deterministic keyword and synonym scoring over `mcp-server/catalogue.json`, the tool catalogue of this release: each job word scores the weight of the best field it appears in (name 4, title 3, purpose 2, method references 1, input names 1) times log(1 + N/df), where N counts all catalogue tools except `find_tool` itself and df counts those eligible tools whose fields hold the word. No model is called and no input is stored. A job that matches no catalogue word returns no match and a warning.

The benchmark uses the hand-written requests in `tests/js/fixtures/find-tool-requests.json` and the release catalogue. Hit@1 counts requests where the expected tool ranks first. Hit@3 counts requests where it ranks in the first three.

The benchmark returned 27/30 (hit@1 90.0 %) and 29/30 (hit@3 96.7 %).

Only the request "Is my pipeline stable on the seabed in waves and current? Required weight" missed its expected tool, `stability_weight`, in the first three. The three matches were `bollard_pull_required`, `submerged_pipe_weight` and `seabed_pressure`, in that order.

Prompt:

> Which Deckhand tool gives the burst pressure of a subsea pipeline?

Arguments:

```json
{
  "job": "Burst pressure of a subsea pipeline"
}
```

Result:

```json
{
  "job": "Burst pressure of a subsea pipeline",
  "matches": [
    {
      "rank": 1,
      "tool": "pipe_burst",
      "title": "Pipe burst pressure (API RP 1111)",
      "score": 27.607,
      "inputs": [
        {
          "input": "outside_diameter_m",
          "unit": "m",
          "required": true
        },
        {
          "input": "wall_thickness_m",
          "unit": "m",
          "required": true
        },
        {
          "input": "smys_mpa",
          "unit": "MPa",
          "required": true
        },
        {
          "input": "smts_mpa",
          "unit": "MPa",
          "required": true
        },
        {
          "input": "burst_design_factor",
          "unit": "dimensionless",
          "required": false
        },
        {
          "input": "net_internal_pressure_mpa",
          "unit": "MPa",
          "required": false
        },
        {
          "input": "pressure_type",
          "unit": null,
          "required": false
        }
      ],
      "reason": "Matched burst (name), pressure (title), pipeline as pipe (name)."
    },
    {
      "rank": 2,
      "tool": "pipeline_wall_check",
      "title": "Pipeline wall check (burst, collapse, propagating buckle, specific gravity)",
      "score": 25.301,
      "inputs": [
        {
          "input": "outside_diameter_m",
          "unit": "m",
          "required": true
        },
        {
          "input": "wall_thickness_m",
          "unit": "m",
          "required": true
        },
        {
          "input": "smys_mpa",
          "unit": "MPa",
          "required": true
        },
        {
          "input": "smts_mpa",
          "unit": "MPa",
          "required": true
        },
        {
          "input": "safety_class",
          "unit": null,
          "required": true
        },
        {
          "input": "design_pressure_mpa",
          "unit": "MPa",
          "required": true
        },
        {
          "input": "manufacturing",
          "unit": null,
          "required": true
        },
        {
          "input": "water_depth_m",
          "unit": "m",
          "required": true
        },
        {
          "input": "steel_density_kg_m3",
          "unit": "kg/m3",
          "required": true
        },
        {
          "input": "coating_density_kg_m3",
          "unit": "kg/m3",
          "required": true
        },
        {
          "input": "coating_thickness_m",
          "unit": "m",
          "required": true
        },
        {
          "input": "contents_density_kg_m3",
          "unit": "kg/m3",
          "required": true
        }
      ],
      "reason": "Matched burst (title), pressure (method), pipeline (name)."
    },
    {
      "rank": 3,
      "tool": "pipe_pressure_containment_dnv",
      "title": "Pipe pressure containment (DNV-OS-F101)",
      "score": 23.224,
      "inputs": [
        {
          "input": "outside_diameter_m",
          "unit": "m",
          "required": true
        },
        {
          "input": "wall_thickness_m",
          "unit": "m",
          "required": true
        },
        {
          "input": "smys_mpa",
          "unit": "MPa",
          "required": true
        },
        {
          "input": "smts_mpa",
          "unit": "MPa",
          "required": true
        },
        {
          "input": "safety_class",
          "unit": null,
          "required": true
        },
        {
          "input": "fabrication_tolerance_pct",
          "unit": "% of nominal wall",
          "required": false
        },
        {
          "input": "corrosion_allowance_m",
          "unit": "m",
          "required": false
        },
        {
          "input": "temperature_derating_mpa",
          "unit": "MPa",
          "required": false
        },
        {
          "input": "design_pressure_mpa",
          "unit": "MPa",
          "required": false
        },
        {
          "input": "code_values",
          "unit": null,
          "required": false
        }
      ],
      "reason": "Matched burst (purpose), pressure (name), pipeline as pipe (name)."
    }
  ],
  "catalogue_tools": 118,
  "server_version": "1.0.0"
}
```

## Continual improvement

Refresh the scores and benchmark with `python scripts/reusable/worked_examples.py refresh_lookup_examples find_tool --dry` after catalogue changes. Track misses such as the request for seabed stability when evaluating ranking changes.
