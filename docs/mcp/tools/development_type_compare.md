# `development_type_compare`

The tool compares two to four development cases of one field on after-tax value: net present value (NPV), break-even price, the difference from the first case split over seven cost lines, and the recovery factor and uptime at which each case is worth what the first case is worth. This calculation is for screening only; it ranks no case and gives no investment advice.

Each case has a unique name and seven annual profiles of equal length (1 to 100 years, each value finite and nonnegative): production, host capex, subsea capex, wells capex, opex, interventions per year and abandonment, plus an uptime in (0, 1] and the cost of one intervention. One flat price, one tax rate, one expensed fraction, one amortisation period and one discount rate apply to every case. The first case is the reference.

The tool follows `worldenergydata.economics.development_case_compare.compare_cases`, which values each case with `field_valuation` unchanged, as `after_tax_field_value` does: revenue = price x production x uptime; opex = operating cost + interventions per year x cost of one intervention; capex = host + subsea + wells, all with the same tax terms. Tax is linear in each line, so the NPV is a sum of one after-tax term per line and the difference from the first case splits over the lines exactly. Losses lower tax immediately; the engine has no loss carry-forward.

Break-even price divides after-tax costs by discounted after-tax production and is given even at a quoted price of zero. Break-even recovery factor scales the case production until its NPV equals the first case NPV; break-even uptime is that factor times the case uptime and is given only inside (0, 1].

## Worked example

The inputs are invented.

> Invented case A spends 100 on the host, 30 on subsea and 20 on wells in year 0 (USD million), then produces 2, 1.5, 1 and 0.5 MMbbl at full uptime with opex of 20, 18, 16 and 14 and abandonment of 10 in the last year. Case B has a host of 140, production of 2.2, 1.65, 1.1 and 0.55 MMbbl and opex of 18, 16, 14 and 12. At 70 USD/bbl, 21 % tax, a fraction of 0.85 of capex expensed at once and the rest amortised over 5 years, what is the after-tax NPV of each case at 10 % a year, and which lines make the difference?

### Arguments

```json
{
  "cases": [
    {
      "label": "A",
      "production_mmbbl": [
        0,
        2,
        1.5,
        1,
        0.5
      ],
      "uptime": 1,
      "host_capex_usd_million": [
        100,
        0,
        0,
        0,
        0
      ],
      "subsea_capex_usd_million": [
        30,
        0,
        0,
        0,
        0
      ],
      "wells_capex_usd_million": [
        20,
        0,
        0,
        0,
        0
      ],
      "opex_usd_million": [
        0,
        20,
        18,
        16,
        14
      ],
      "interventions_per_year": [
        0,
        0,
        0,
        0,
        0
      ],
      "intervention_cost_usd_million": 0,
      "abandonment_usd_million": [
        0,
        0,
        0,
        0,
        10
      ]
    },
    {
      "label": "B",
      "production_mmbbl": [
        0,
        2.2,
        1.65,
        1.1,
        0.55
      ],
      "uptime": 1,
      "host_capex_usd_million": [
        140,
        0,
        0,
        0,
        0
      ],
      "subsea_capex_usd_million": [
        30,
        0,
        0,
        0,
        0
      ],
      "wells_capex_usd_million": [
        20,
        0,
        0,
        0,
        0
      ],
      "opex_usd_million": [
        0,
        18,
        16,
        14,
        12
      ],
      "interventions_per_year": [
        0,
        0,
        0,
        0,
        0
      ],
      "intervention_cost_usd_million": 0,
      "abandonment_usd_million": [
        0,
        0,
        0,
        0,
        10
      ]
    }
  ],
  "price_usd_per_bbl": 70,
  "tax_rate_percent": 21,
  "expensed_fraction": 0.85,
  "amortisation_years": 5,
  "discount_rate_percent": 10
}
```

### Result

```json
{
  "cases": [
    {
      "label": "A",
      "npv_usd_million": 58.81478818793923,
      "break_even_price_usd_per_bbl": 51.187899384064835,
      "difference_by_line": {
        "revenue_delta_usd_million": 0,
        "host_delta_usd_million": 0,
        "subsea_delta_usd_million": 0,
        "wells_delta_usd_million": 0,
        "opex_delta_usd_million": 0,
        "interventions_delta_usd_million": 0,
        "abandonment_delta_usd_million": 0
      },
      "break_even_recovery_factor": 1,
      "break_even_uptime": 1
    },
    {
      "label": "B",
      "npv_usd_million": 55.14625878855543,
      "break_even_price_usd_per_bbl": 53.96480945624365,
      "difference_by_line": {
        "revenue_delta_usd_million": 21.885036962157898,
        "host_delta_usd_million": -30.328876384879123,
        "subsea_delta_usd_million": 0,
        "wells_delta_usd_million": 0,
        "opex_delta_usd_million": 4.775310023337404,
        "interventions_delta_usd_million": 0,
        "abandonment_delta_usd_million": 0
      },
      "break_even_recovery_factor": 1.0152388443870541,
      "break_even_uptime": null
    }
  ]
}
```

Warning: Losses lower tax in the year they arise (negative tax): this assumes other taxable income in the same country. Loss carry-forward is not offered, because the engine has none.
Warning: No case is ranked or recommended: the tool compares the user's own numbers only. The first case is the reference.
Warning: B: no break-even uptime is given: matching A needs an uptime outside (0, 1].

## Continual improvement

Add an independently published comparison of development concepts when one with matching tax and timing assumptions becomes available, and a sourced list of what each development type usually changes (aceengineer-website#829).
