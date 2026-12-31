# `bsee_decommissioning_estimate`

`bsee_decommissioning_estimate` returns BSEE's own P50, P70 and P90 decommissioning cost estimates of one US Gulf deepwater lease (`lease`, such as `G02638`; the G and leading zeros may be left out), or of every lease that lists a BOEM field name code (`field`, such as `MC194`), by asset class (platform, well, pipeline, floating host) and scope (installed, proposed, site clearance). Each value is BSEE's distribution column at the percentile plus `DTR_COST` (the deterministic part), divided by one million, as the curated table of worldenergydata holds it. These are BSEE's published estimates, not a model: nothing is computed, escalated, allocated or summed. BSEE does not disclose the price basis or year, so no escalation is applied. Deterministic-only costs repeat across the three bands. Water depth is BSEE's maximum block depth, not the depth of the asset. Shallow-water leases (block depth of 1,000 ft or less) are not in the table and are refused, as are an unknown field code, both or neither of `lease` and `field`, and a filter that leaves no estimate. A lease total is never summed or split across the field codes the lease lists. The data are the 2169 Gulf rows (369 leases) of the BSEE Decommissioning Cost Estimates (retrieved 2026-12-14), pinned by sha256; the tool is a port of `worldenergydata.decommissioning.abex_lookup.mcp_tool`. Every answer names the file, its retrieval date and the snapshot age.

Prompt:

> What does BSEE estimate it costs to decommission the platform on US Gulf lease G02638?

Arguments:

```json
{
  "lease": "G02638"
}
```

Result:

```json
{
  "query": {
    "lease": "G02638"
  },
  "leases": [
    "G02638"
  ],
  "groups": [
    {
      "lease": "G02638",
      "asset_class": "platform",
      "scope": "installed",
      "usd_mm": {
        "P50": 47.114903,
        "P70": 47.114903,
        "P90": 47.114903
      },
      "deterministic_usd_mm": 47.114903,
      "asset_count": 1,
      "block_water_depth_m": 411,
      "structure_type": "FIXED",
      "pipeline_km": null,
      "field_codes": [
        "MC194"
      ],
      "bsee_columns": {
        "P50": "mv_decom_cost_totals LSE Platforms Decom Cost P50_COST + DTR_COST",
        "P70": "mv_decom_cost_totals LSE Platforms Decom Cost P70_COST + DTR_COST",
        "P90": "mv_decom_cost_totals LSE Platforms Decom Cost P90_COST + DTR_COST"
      }
    },
    {
      "lease": "G02638",
      "asset_class": "platform",
      "scope": "site clearance",
      "usd_mm": {
        "P50": 0.559178,
        "P70": 0.61988,
        "P90": 0.722721
      },
      "deterministic_usd_mm": 0,
      "asset_count": 1,
      "block_water_depth_m": 411,
      "structure_type": null,
      "pipeline_km": null,
      "field_codes": [
        "MC194"
      ],
      "bsee_columns": {
        "P50": "mv_decom_cost_totals LSE Platforms Site Clear Cost P50_COST + DTR_COST",
        "P70": "mv_decom_cost_totals LSE Platforms Site Clear Cost P70_COST + DTR_COST",
        "P90": "mv_decom_cost_totals LSE Platforms Site Clear Cost P90_COST + DTR_COST"
      }
    },
    {
      "lease": "G02638",
      "asset_class": "well",
      "scope": "installed",
      "usd_mm": {
        "P50": 12.465262,
        "P70": 12.465262,
        "P90": 12.465262
      },
      "deterministic_usd_mm": 12.465262,
      "asset_count": 18,
      "block_water_depth_m": 411,
      "structure_type": null,
      "pipeline_km": null,
      "field_codes": [
        "MC194"
      ],
      "bsee_columns": {
        "P50": "mv_decom_cost_totals LSE Wells Decom Cost P50_COST + DTR_COST",
        "P70": "mv_decom_cost_totals LSE Wells Decom Cost P70_COST + DTR_COST",
        "P90": "mv_decom_cost_totals LSE Wells Decom Cost P90_COST + DTR_COST"
      }
    }
  ],
  "units": {
    "usd_mm": "USD million, price basis undisclosed",
    "block_water_depth_m": "m",
    "pipeline_km": "km"
  },
  "notes": [
    "BSEE's own P50, P70 and P90 decommissioning cost estimates per lease, asset class and scope, in USD million: the selected distribution column plus DTR_COST (the deterministic part), divided by one million (ABEX.md).",
    "BSEE does not disclose the price basis or year; no escalation is applied and none may be added.",
    "Deterministic-only costs repeat across the three bands.",
    "An estimate at or below USD 1 per counted item is treated as unpriced and its group is left out of the table.",
    "Water depth is BSEE's maximum block depth in metres, not the depth of the asset.",
    "Deepwater leases only (block depth greater than 1,000 ft, 304.8 m); shallow-water leases are not in the table.",
    "BSEE gives lease totals: a lease with several field codes is listed once per group and its amount is never summed or allocated across fields."
  ],
  "source": {
    "dataset": "BSEE Decommissioning Cost Estimates (mv_decom_cost_totals and related tables)",
    "address": "https://www.data.bsee.gov/Leasing/Files/DecomCostEstRawData.zip",
    "archive_sha256": "08e08611c0bf32cc2161321dc00106eb1a1fe5bcf6d9d4188389018d1b2954e7",
    "query_rules": "https://www.data.bsee.gov/Leasing/DecomCostEst/Default.aspx",
    "terms_url": "https://www.data.bsee.gov/Main/HtmlPage.aspx?page=Disclaimer",
    "licence": "US Government work (BSEE, US Department of the Interior); 17 U.S.C. 105.",
    "retrieved": "2026-12-14",
    "table": "worldenergydata data/modules/cost/curated/abex_observations.csv",
    "table_sha256": "7c322df54576b00050676060ca6ad6c54772745d5f248a15e9b94e65a13a448e"
  }
}
```

Source: BSEE Decommissioning Cost Estimates, https://www.data.bsee.gov/Leasing/Files/DecomCostEstRawData.zip (US Government work; terms https://www.data.bsee.gov/Main/HtmlPage.aspx?page=Disclaimer).
