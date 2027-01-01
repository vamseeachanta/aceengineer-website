# `asset_class_value_anchor`

`asset_class_value_anchor` returns the price gap of one asset class to its fundamental anchor and the real annual return over a horizon under three scenarios the caller states, for equities, bonds, housing, gold, commodities or cash. The return is the building-block product (1 + income yield) (1 + real growth) (1 + price gap)^(-1/H) - 1; the last factor closes the gap to the anchor over H years and is left out for bonds held to maturity and for cash. The engine is assethold `modules/asset_value` (assethold #56, part of assethold #44). The caller brings every market input; the tool bundles no market data. Full reversion within the horizon is an assumption, not a finding, and the result is general education, not advice on any security. Page and equation locators of the method references are not established in the engine. The inputs below are invented.

Prompt:

> With invented inputs, equities trade at a CAPE of 30 against a long-run mean of 17, with a dividend yield of 0.015 and real earnings growth of 0.015 a year, a real bond yield of 0.02, and 10 years for the CAPE to return to its mean. What real return a year follows, with the real bond yield at 0.03 or the CAPE at 25 as the other scenarios?

Arguments:

```json
{
  "asset_class": "equities",
  "inputs": {
    "cape": 30,
    "cape_long_run_mean": 17,
    "real_bond_yield": 0.02,
    "dividend_yield": 0.015,
    "real_earnings_growth": 0.015
  },
  "horizon_years": 10,
  "scenarios": [
    {
      "name": "base",
      "basis": "invented inputs for a worked example"
    },
    {
      "name": "higher_inflation",
      "basis": "invented: higher inflation",
      "overrides": {
        "real_bond_yield": 0.03
      }
    },
    {
      "name": "policy_normalised",
      "basis": "invented: policy normalised",
      "overrides": {
        "cape": 25
      }
    }
  ]
}
```

Result:

```json
{
  "asset_class": "equities",
  "method": "equity_cape",
  "horizon_years": 10,
  "anchor": {
    "compares": "CAPE",
    "today": 30,
    "anchor": 17
  },
  "price_reverts_to_anchor": true,
  "scenarios": [
    {
      "scenario": "base",
      "basis": "invented inputs for a worked example",
      "real_return_pct_per_yr": -2.665937285424047,
      "income_yield_pct_per_yr": 1.5,
      "real_growth_pct_per_yr": 1.5,
      "price_vs_anchor_pct": 76.47058823529412,
      "diagnostics": {
        "earnings_yield": 0.03333333333333333,
        "excess_earnings_yield": 0.013333333333333332
      }
    },
    {
      "scenario": "higher_inflation",
      "basis": "invented: higher inflation",
      "real_return_pct_per_yr": -2.665937285424047,
      "income_yield_pct_per_yr": 1.5,
      "real_growth_pct_per_yr": 1.5,
      "price_vs_anchor_pct": 76.47058823529412,
      "diagnostics": {
        "earnings_yield": 0.03333333333333333,
        "excess_earnings_yield": 0.003333333333333334
      }
    },
    {
      "scenario": "policy_normalised",
      "basis": "invented: policy normalised",
      "real_return_pct_per_yr": -0.8750512536205179,
      "income_yield_pct_per_yr": 1.5,
      "real_growth_pct_per_yr": 1.5,
      "price_vs_anchor_pct": 47.058823529411775,
      "diagnostics": {
        "earnings_yield": 0.04,
        "excess_earnings_yield": 0.02
      }
    }
  ],
  "base_pct_per_yr": -2.665937285424047,
  "low_pct_per_yr": -2.665937285424047,
  "high_pct_per_yr": -0.8750512536205179,
  "price_vs_anchor_pct": 76.47058823529412
}
```

Warning: The base price is 76.47059 % above its anchor. The calculation assumes the gap closes over 10 years.
