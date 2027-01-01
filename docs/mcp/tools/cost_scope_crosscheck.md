# `cost_scope_crosscheck`

`cost_scope_crosscheck` compares the quantities and quoted costs of a subsea or field-development scope with published figures held by worldenergydata: unit rates from contract awards, and sanctioned projects of 2016 to 2026. It is a comparison with a small public data set, not a cost estimate or a check of a bid.

| Input | Unit | Use |
|---|---|---|
| `quantities`: `wells`, `trees`, `manifolds`, `risers` | count | Whole numbers |
| `quantities`: `surf_km`, `umbilical_km`, `tieback_km` | km | |
| `quantities.host_tonnes` | t | Use the quoted fabrication weight. The references mix fixed-platform topsides and floating hosts. |
| `quotes.<element>` | millions of the currency | `value`, `currency` and `money_year` (1998 to 2026). Needs the matching quantity; `project_capex` needs `wells` |
| `quotes.opex_per_boe` | currency per boe | Also needs `cost_scope` |
| `development_type` | label | Selects the register projects for `project_capex` and the quantity ranges |
| `region`, `host_type`, `water_depth_m`, `fid_year`, `award_year` | | Recorded only. They select nothing |

At least one quantity or quote is needed. Do not enter client, project or company names.

How to read the reply:

- Each published figure is restated from its own money year to USD of 2026 with two BLS producer price indices in equal weights. The 2026 index values are provisional.
- Each range lists its `source_rows`. A cost row gives the published figure, `source_year`, `money_year`, factor, restated figure, source title, address, page and retrieval date. The range repeats the years in `source_years` and `source_money_years`.
- A count or a length has no money year, so `money_year` is null in `quantity_checks`. A separate measurement citation gives its own `source_year`. Otherwise the row uses the register cost year or null.
- A range needs two independent sources. Otherwise the status is `no reference range` with the reason, and no number is given. On the data of 19 Dec 2026 this applies to manifolds, umbilicals, risers and operating cost per boe.
- P10, P50 and P90 are given only for five or more point values. Published ranges and one-sided bounds are never reduced to a midpoint.
- Do not add overlapping ranges. SURF equipment varies by award. Check each row’s `scope_note` and `derivation` for the included equipment and denominator. The 2023 infield award uses 37 km of flowlines. Its 47 km of umbilicals are separate. The 190 km pipeline award includes cables. The 2015 two-line award uses 52 km of export pipeline plus 3.6 km of condensate pipeline.
- `span_position` uses the largest published point or upper bound as the high end. A quote above that end can still fall below a one-sided lower bound. Check `row_positions` for the individual awards. The tool gives no PASS or FAIL. A quote in another currency is not compared.

A quote more than 20 times outside the published figures per unit gives a unit warning, because that is more often thousands or billions entered as millions than a price. A scope with many quantities gives a long reply, because every source row is included.

The figures are facts with their citations. The verbatim quotes, operators and partners in the worldenergydata tables are not copied here. The reuse terms of the cited sources are not recorded, so `licence` is null with a note.

Prompt:

> We have 4 subsea trees quoted at 80 million USD in 2025 money. How does that compare with published awards? Show the sources.

Arguments:

```json
{
  "quantities": {
    "trees": 4
  },
  "quotes": {
    "trees": {
      "value": 80,
      "currency": "USD",
      "money_year": 2025
    }
  }
}
```

Result:

```json
{
  "money_basis": {
    "currency": "USD",
    "money_year": 2026,
    "index_path": "0.5*index_ppi_machinery[money_year:2026]+0.5*index_ppi_drilling[money_year:2026]"
  },
  "summary": {
    "no_reference_range": [],
    "quantities_with_range": [],
    "quantities_without_range": [
      "trees"
    ],
    "with_range": [
      "trees"
    ]
  },
  "elements": [
    {
      "element": "trees",
      "dataset": "unit_rates",
      "quantity": 4,
      "rate_unit": "USD_MM_2026/tree",
      "basis": "Subsea production system award divided by tree count; carries the manifolds and controls of the same award.",
      "status": "range",
      "range": {
        "high": 30.7666,
        "low": 10.5928,
        "n_rows": 5,
        "n_sources": 5,
        "open_ended_rows": 1,
        "p10": null,
        "p50": null,
        "p90": null,
        "percentile_basis": "not computed: 0 point value(s), 5 needed; ranges and one-sided bounds are never collapsed to a midpoint",
        "point_rows": 0,
        "unit": "USD_MM_2026/tree",
        "money_year": 2026,
        "source_years": [
          2010,
          2020,
          2021,
          2023,
          2024
        ],
        "source_money_years": [
          2010,
          2020,
          2021,
          2023,
          2024
        ]
      },
      "scaled_range": {
        "high": 123.0665,
        "low": 42.3713,
        "p10": null,
        "p50": null,
        "p90": null,
        "quantity": 4,
        "unit": "USD_MM_2026"
      },
      "pending_sources": [
        "sub-tree-operator-filings"
      ],
      "quote": {
        "value": 80,
        "currency": "USD",
        "money_year": 2025,
        "value_usd_mm_2026": 80.965,
        "escalation_factor": 1.012062,
        "position": {
          "row_positions": {
            "above": 0,
            "below": 1,
            "within": 4
          },
          "span_position": "within span",
          "unit_value": 20.2412
        }
      },
      "source_rows": [
        {
          "id": "sub-payara-technipfmc-2020",
          "source_url": "https://www.oedigital.com/news/482115-technipfmc-nets-large-subsea-order-from-exxon-for-payara-development-in-guyana",
          "restated_usd_2026": {
            "high": 30.7666,
            "low": 15.3896,
            "value": null
          },
          "published": {
            "value": null,
            "low": 12.2,
            "high": 24.39,
            "currency": "USD",
            "unit": "mm_each"
          },
          "money_year": 2020,
          "escalation_factor": 1.261444,
          "region": "South America",
          "confidence": "medium",
          "source_title": "TechnipFMC / OE Digital",
          "page_reference": "press release body",
          "source_year": 2020,
          "retrieved": "2026-07-15",
          "source_context": "Payara",
          "value_kind": "range",
          "scope_note": "41 enhanced vertical deepwater trees + 10 manifolds + 6 flexible risers + controls",
          "derivation": "RATE_LOW = 500 / 41; RATE_HIGH = 1000 / 41 (USD MM TechnipFMC 'large' band / tree count)",
          "notes": "TechnipFMC 'large' = USD 500-1,000 million. Per-tree figure carries manifolds and controls."
        },
        {
          "id": "sub-yellowtail-technipfmc-2021",
          "source_url": "https://www.upstreamonline.com/field-development/exxonmobil-hands-out-big-subsea-hardware-contract-for-guyanas-yellowtail-project/2-1-1098871",
          "restated_usd_2026": {
            "high": 24.3226,
            "low": 12.1551,
            "value": null
          },
          "published": {
            "value": null,
            "low": 9.8,
            "high": 19.61,
            "currency": "USD",
            "unit": "mm_each"
          },
          "money_year": 2021,
          "escalation_factor": 1.240316,
          "region": "South America",
          "confidence": "medium",
          "source_title": "TechnipFMC / Upstream",
          "page_reference": "press release body",
          "source_year": 2021,
          "retrieved": "2026-07-15",
          "source_context": "Yellowtail",
          "value_kind": "range",
          "scope_note": "51 enhanced vertical deepwater trees + 12 manifolds + controls",
          "derivation": "RATE_LOW = 500 / 51; RATE_HIGH = 1000 / 51 (USD MM TechnipFMC 'large' band / tree count)",
          "notes": "TechnipFMC 'large' = USD 500-1,000 million. Per-tree figure carries manifolds and controls."
        },
        {
          "id": "sub-uaru-technipfmc-2023",
          "source_url": "https://oceannews.com/news/subsea-and-survey/technipfmc-awarded-major-subsea-contract-for-exxonmobil-s-guyana-uaru-project/",
          "restated_usd_2026": {
            "high": 23.6249,
            "low": 11.8073,
            "value": null
          },
          "published": {
            "value": null,
            "low": 11.36,
            "high": 22.73,
            "currency": "USD",
            "unit": "mm_each"
          },
          "money_year": 2023,
          "escalation_factor": 1.039372,
          "region": "South America",
          "confidence": "medium",
          "source_title": "TechnipFMC / OceanNews",
          "page_reference": "press release body",
          "source_year": 2023,
          "retrieved": "2026-07-15",
          "source_context": "Uaru",
          "value_kind": "range",
          "scope_note": "44 subsea trees + 12 manifolds + controls",
          "derivation": "RATE_LOW = 500 / 44; RATE_HIGH = 1000 / 44 (USD MM TechnipFMC 'large' band / tree count)",
          "notes": "TechnipFMC 'large' = USD 500-1,000 million. Per-tree figure carries manifolds and controls."
        },
        {
          "id": "sub-whiptail-technipfmc-2024",
          "source_url": "https://www.businesswire.com/news/home/20240415018073/en/TechnipFMC-Awarded-Large-Subsea-Contract-for-ExxonMobil-Guyanas-Whiptail-Project",
          "restated_usd_2026": {
            "high": 21.1755,
            "low": 10.5928,
            "value": null
          },
          "published": {
            "value": null,
            "low": 10.42,
            "high": 20.83,
            "currency": "USD",
            "unit": "mm_each"
          },
          "money_year": 2024,
          "escalation_factor": 1.016586,
          "region": "South America",
          "confidence": "medium",
          "source_title": "TechnipFMC / Business Wire",
          "page_reference": "press release body",
          "source_year": 2024,
          "retrieved": "2026-07-15",
          "source_context": "Whiptail",
          "value_kind": "range",
          "scope_note": "48 subsea trees + 12 manifolds + controls",
          "derivation": "RATE_LOW = 500 / 48; RATE_HIGH = 1000 / 48 (USD MM TechnipFMC 'large' band / tree count)",
          "notes": "TechnipFMC 'large' = USD 500-1,000 million. Per-tree figure carries manifolds and controls."
        },
        {
          "id": "sub-jack-stmalo-cameron-2010",
          "source_url": "https://www.offshore-technology.com/projects/jackstmalodeepwaterp/",
          "restated_usd_2026": {
            "high": null,
            "low": 24.8176,
            "value": null
          },
          "published": {
            "value": null,
            "low": 19.166666666666668,
            "high": null,
            "currency": "USD",
            "unit": "mm_each"
          },
          "money_year": 2010,
          "escalation_factor": 1.294831,
          "region": "US Gulf of Mexico",
          "confidence": "medium",
          "source_title": "Offshore Technology",
          "page_reference": "press release body",
          "source_year": 2010,
          "retrieved": "2026-07-15",
          "source_context": "Jack/St. Malo (initial phase)",
          "value_kind": "lower_bound",
          "scope_note": "12 subsea trees rated 15,000 psi + manifolds + engineering and project management",
          "derivation": "RATE_LOW = 230 / 12 (USD MM / tree)",
          "notes": "The award for 12 trees exceeds USD 230 million. The announcement gives no upper bound. https://ae.marketscreener.com/quote/stock/CAMERON-INTERNATIONAL-COR-11973/news/CAMERON-INTL-Cameron-Receives-Award-for-Subsea-Systems-from-Chevron-13301472/"
        }
      ],
      "selection": {
        "category": "subsea_hardware",
        "currency": "USD",
        "item": "subsea tree",
        "scope": "sps_package",
        "unit": "mm_each"
      }
    }
  ],
  "quantity_checks": [
    {
      "quantity": "trees",
      "value": 4,
      "dataset": "sanctioned_register",
      "register_column": "subsea_trees",
      "status": "no reference range",
      "reason": "development_type not given; register rows are matched on it",
      "range": null,
      "position": null,
      "selection": {
        "development_type": null
      }
    }
  ],
  "source": {
    "worldenergydata_commit": "942a0d741ad85c8913fe3f39bdba62bcd98c003a",
    "tables": [
      {
        "table": "unit_rates",
        "addresses": [
          "https://github.com/vamseeachanta/worldenergydata/blob/942a0d741ad85c8913fe3f39bdba62bcd98c003a/data/modules/cost/curated/unit_rates.csv"
        ],
        "licence": null,
        "licence_note": "Facts with citation from public company and regulator disclosures; each row carries its source address (SOURCE_URL). No third-party table is copied. Reuse terms of the cited sources are not recorded in the repository. The repository's MIT licence covers its code; it does not extend to source data (data/modules/cost/curated/ABEX.md, 'Terms of use')."
      },
      {
        "table": "sanctioned_register",
        "addresses": [
          "https://github.com/vamseeachanta/worldenergydata/blob/942a0d741ad85c8913fe3f39bdba62bcd98c003a/data/modules/cost/staging/africa-middle-east-2016-2026.csv",
          "https://github.com/vamseeachanta/worldenergydata/blob/942a0d741ad85c8913fe3f39bdba62bcd98c003a/data/modules/cost/staging/americas-2016-2026.csv",
          "https://github.com/vamseeachanta/worldenergydata/blob/942a0d741ad85c8913fe3f39bdba62bcd98c003a/data/modules/cost/staging/asia-pacific-caspian-2016-2026.csv",
          "https://github.com/vamseeachanta/worldenergydata/blob/942a0d741ad85c8913fe3f39bdba62bcd98c003a/data/modules/cost/staging/europe-2016-2026.csv"
        ],
        "licence": null,
        "licence_note": "Facts with citation from public company and regulator disclosures; each row carries its source address (SOURCE_URL). No third-party table is copied. Reuse terms of the cited sources are not recorded in the repository. The repository's MIT licence covers its code; it does not extend to source data (data/modules/cost/curated/ABEX.md, 'Terms of use')."
      },
      {
        "table": "field_opex",
        "addresses": [
          "https://github.com/vamseeachanta/worldenergydata/blob/942a0d741ad85c8913fe3f39bdba62bcd98c003a/data/modules/cost/curated/field_opex_observations.csv"
        ],
        "licence": null,
        "licence_note": "Facts with citation from public company and regulator disclosures; each row carries its source address (SOURCE_URL). No third-party table is copied. Reuse terms of the cited sources are not recorded in the repository. The repository's MIT licence covers its code; it does not extend to source data (data/modules/cost/curated/ABEX.md, 'Terms of use'). FIELD_OPEX.md 'Terms of use': not yet checked for the candidate sources."
      }
    ],
    "price_indices": [
      {
        "series_id": "PCU333132333132",
        "title": "PPI by Industry: Oil and Gas Field Machinery and Equipment (NAICS 333132) (PCU333132333132)",
        "publisher": "U.S. Bureau of Labor Statistics via FRED",
        "url": "https://fred.stlouisfed.org/series/PCU333132333132",
        "retrieval_dates": [
          "2026-12-18"
        ]
      },
      {
        "series_id": "PCU213111213111",
        "title": "PPI by Industry: Drilling Oil and Gas Wells (NAICS 213111) (PCU213111213111)",
        "publisher": "U.S. Bureau of Labor Statistics via FRED",
        "url": "https://fred.stlouisfed.org/series/PCU213111213111",
        "retrieval_dates": [
          "2026-12-18"
        ]
      }
    ]
  }
}
```

Warning: No reference range for the quantity trees: development_type not given; register rows are matched on it. No value is estimated.

Warning: The 2026 index values are part-year means and provisional. They affect every figure restated to 2026.
