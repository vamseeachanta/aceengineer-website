# `cost_escalation_factor`

`cost_escalation_factor` restates a USD amount between money years 1998 to 2026 with two public BLS producer price indices in equal weights: oil and gas field machinery, and drilling oil and gas wells. Supply `amount_usd`, `base_year` and `target_year`. Both years are measured against 2026, whose index values are part-year and provisional. Other years are refused, never extrapolated.

Prompt:

> What is 1,000,000 USD of 2010 worth in 2020 money, using the public oil and gas producer price indices?

Arguments:

```json
{
  "amount_usd": 1000000,
  "base_year": 2010,
  "target_year": 2020
}
```

Result:

```json
{
  "factor": 1.0264675002024046,
  "amount_usd": 1026467.5002024046,
  "amount_money_year": 2020,
  "reference_year": 2026,
  "index_path": "(0.5*index_ppi_machinery[2010:2026]+0.5*index_ppi_drilling[2010:2026]) / (0.5*index_ppi_machinery[2020:2026]+0.5*index_ppi_drilling[2020:2026])",
  "index_points": [
    {
      "component": "index_ppi_drilling",
      "year": 2010,
      "value": 325.9333
    },
    {
      "component": "index_ppi_drilling",
      "year": 2020,
      "value": 313.95
    },
    {
      "component": "index_ppi_drilling",
      "year": 2026,
      "value": 400.1825
    },
    {
      "component": "index_ppi_machinery",
      "year": 2010,
      "value": 247.05
    },
    {
      "component": "index_ppi_machinery",
      "year": 2020,
      "value": 269.5417
    },
    {
      "component": "index_ppi_machinery",
      "year": 2026,
      "value": 336.447
    }
  ],
  "provisional_years": [
    2026
  ],
  "source": {
    "licence": "US Government work, public domain",
    "csv_sha256": "f9304ec3c04d5352466f004cfe19978f51c4f13302815aaf846d852720e7b0bf",
    "series": [
      {
        "component": "index_ppi_machinery",
        "series_id": "PCU333132333132",
        "title": "PPI by Industry: Oil and Gas Field Machinery and Equipment (NAICS 333132) (PCU333132333132)",
        "publisher": "U.S. Bureau of Labor Statistics via FRED",
        "url": "https://fred.stlouisfed.org/series/PCU333132333132",
        "retrieval_dates": [
          "2026-12-18"
        ]
      },
      {
        "component": "index_ppi_drilling",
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

Warning: The 2026 index values are part-year means and provisional. They affect the factor between any two different years.
