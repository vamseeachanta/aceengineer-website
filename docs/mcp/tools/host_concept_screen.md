# `host_concept_screen`

`host_concept_screen` ranks offshore host concepts (TLP, spar, semi-submersible, FPSO, subsea tieback and dry-tree unit) for one prospect. Each concept gets a suitability score from water depth, recoverable volume, distance to infrastructure and fluid; a concept outside its hard depth band, or a tieback with no receiving infrastructure, is gated to 0. Three decision axes follow: weeks from concept to first oil, development rig-days and an intervention index. Each axis is normalised over the candidates and weighted by the user. The composite is 0.85 of the weighted axes plus 0.15 of the suitability. The reply names the axis that most separates the first two concepts. CAPEX is not scored: the engine's CAPEX estimate rests on unsourced screening assumptions. All factors are the generic Gulf of Mexico defaults of digitalmodel `field_development` (basis generic_gom_2024). It is a screening ranking; it selects no concept. The inputs below are invented.

Prompt:

> A prospect lies in 1,500 m of water with 300 million barrels of recoverable oil. It needs 8 development wells and a capacity of 120,000 bbl/day; the nearest infrastructure is 80 km away. Rank the host concepts with the default weights and say which axis separates the first two.

Arguments:

```json
{
  "water_depth_m": 1500,
  "reservoir_size_mmbbl": 300,
  "production_capacity_bopd": 120000,
  "well_count": 8,
  "fluid_type": "oil",
  "distance_to_infra_km": 80
}
```

Result:

```json
{
  "selected_host": "TLP",
  "governing_axis": "schedule",
  "lead_over_second": 5.269999999999996,
  "weights_used": {
    "schedule": 0.25,
    "rig_days": 0.15,
    "intervention": 0.25
  },
  "concepts": [
    {
      "host": "TLP",
      "gated": false,
      "composite": 74.31,
      "weighted_axis_score": 70.66,
      "suitability": 95,
      "suitability_axes": {
        "depth_score": 100,
        "reservoir_score": 100,
        "distance_score": 80,
        "fluid_score": 90
      },
      "schedule_weeks": 332,
      "rig_days": 760,
      "intervention_index": 12,
      "normalised": {
        "schedule_score": 30.77,
        "rig_days_score": 88.24,
        "intervention_score": 100
      },
      "reason": null,
      "rank": 1
    },
    {
      "host": "Dry_Tree_Unit",
      "gated": false,
      "composite": 69.04,
      "weighted_axis_score": 64.5,
      "suitability": 94.8,
      "suitability_axes": {
        "depth_score": 100,
        "reservoir_score": 100,
        "distance_score": 80,
        "fluid_score": 88
      },
      "schedule_weeks": 371,
      "rig_days": 744.8,
      "intervention_index": 12,
      "normalised": {
        "schedule_score": 7.69,
        "rig_days_score": 100,
        "intervention_score": 100
      },
      "reason": null,
      "rank": 2
    },
    {
      "host": "Spar",
      "gated": false,
      "composite": 67.08,
      "weighted_axis_score": 62.24,
      "suitability": 94.5,
      "suitability_axes": {
        "depth_score": 100,
        "reservoir_score": 100,
        "distance_score": 80,
        "fluid_score": 85
      },
      "schedule_weeks": 345,
      "rig_days": 775.2,
      "intervention_index": 12.6,
      "normalised": {
        "schedule_score": 23.08,
        "rig_days_score": 76.47,
        "intervention_score": 92.86
      },
      "reason": null,
      "rank": 3
    },
    {
      "host": "Semi",
      "gated": false,
      "composite": 42.42,
      "weighted_axis_score": 33.22,
      "suitability": 94.5,
      "suitability_axes": {
        "depth_score": 100,
        "reservoir_score": 100,
        "distance_score": 80,
        "fluid_score": 85
      },
      "schedule_weeks": 358,
      "rig_days": 798,
      "intervention_index": 17.4,
      "normalised": {
        "schedule_score": 15.38,
        "rig_days_score": 58.82,
        "intervention_score": 35.71
      },
      "reason": null,
      "rank": 4
    },
    {
      "host": "Subsea_Tieback",
      "gated": false,
      "composite": 41.56,
      "weighted_axis_score": 38.46,
      "suitability": 59.1,
      "suitability_axes": {
        "depth_score": 100,
        "reservoir_score": 35,
        "distance_score": 3,
        "fluid_score": 80
      },
      "schedule_weeks": 215,
      "rig_days": 874,
      "intervention_index": 20.4,
      "normalised": {
        "schedule_score": 100,
        "rig_days_score": 0,
        "intervention_score": 0
      },
      "reason": null,
      "rank": 5
    },
    {
      "host": "FPSO",
      "gated": false,
      "composite": 29.21,
      "weighted_axis_score": 17.78,
      "suitability": 94,
      "suitability_axes": {
        "depth_score": 100,
        "reservoir_score": 100,
        "distance_score": 80,
        "fluid_score": 80
      },
      "schedule_weeks": 384,
      "rig_days": 836,
      "intervention_index": 18,
      "normalised": {
        "schedule_score": 0,
        "rig_days_score": 29.41,
        "intervention_score": 28.57
      },
      "reason": null,
      "rank": 6
    }
  ]
}
```

TLP ranks first with a composite of 74.31, 5.27 points ahead of the dry-tree unit. Schedule separates the two. Production capacity enters only the excluded CAPEX calculation and has no effect on the ranking.

When you supply `workover_frequency_per_well_decade`, the report shows it in `1/well/decade`. The tool accepts a finite rate from 0 to 20 workovers per well per decade and assumes 1.5 if you omit it.

The report shows the rig-day weight (`weights.rig_days` when supplied and `weights_used.rig_days` in the result) as dimensionless, with unit `1`. Each weight must be a finite number from 0 to 100. At least one weight must be positive after defaults are applied.

The host table gives development rig-days for each concept in days. For TLP, 8 wells × 95 days per well × 1.00 gives 760 days. Setting the rig-day weight to 0 removes its contribution to the score. The drilling estimate stays at 760 days.

## Continual improvement

Check the assumed Gulf of Mexico factors against published field data and compare the rankings with actual host choices.
