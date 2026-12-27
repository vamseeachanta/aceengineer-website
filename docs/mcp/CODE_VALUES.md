# Values from your own edition of a code

A user who works to an edition that we do not have can supply the values from their own copy, and the tool calculates with them. The tools that take them are `sn_fatigue_life`, `pipe_pressure_containment_dnv` and `cathodic_protection_anode_design`.

1. Ask the assistant for the check and name the edition. The assistant calls [`code_values_needed`](tools/code_values_needed.md), which lists each value with its unit, meaning and ordinary range, and the chapter subject where it normally stands.
2. The assistant reads the values in your document, in your chat, and you confirm them.
3. The assistant calls the calculation with `code_values`. The reply shows the result with your values beside the result with ours, the difference and the value that causes it.

The document stays with you. The server receives numbers, units, field names, and the short names of the standard, the edition and the clause. It stores nothing and logs none of it.

**What is refused:** a missing value, a wrong unit or sign, a value outside its limits, an unknown field, and a name longer than 40 characters. A missing value is never filled from our edition. A value outside its ordinary range is calculated with a warning.

**What cannot be represented:** the tools use the formulas of the edition we checked. The reply lists the other assumptions that still apply. If your edition uses another formula, or needs a value that is not listed, do not use the result for that edition. The tools can see this in some cases only: an extra value, two S-N slopes that do not meet, two slopes in free corrosion, or a system pressure test outside the low safety class.

A verdict with supplied values stands in `verdicts`, with what it rests on. For anode design, supply the electrochemical capacity [Ah/kg] and the design driving voltage [V] along with the other listed values. To find the voltage, subtract the anode closed-circuit potential from the steel protection potential on the same reference scale. The comparison uses 2,000 Ah/kg and 0.25 V for our edition and takes the other values from the main inputs.

## Worked example, with made-up values

The code, the edition and the factor 1.2 below are made up. They belong to no real standard.

> Check a 0.5 m pipe with a 0.02 m wall, SMYS 450 MPa, SMTS 535 MPa, in the normal safety class, for 28 MPa, with the factors of my own edition: gamma_sc 1.138, gamma_m 1.2, gamma_inc 1.1 and alpha_u 0.96 from Made-up Code 2030, clause 1.2.

```json
{
  "outside_diameter_m": 0.5,
  "wall_thickness_m": 0.02,
  "smys_mpa": 450,
  "smts_mpa": 535,
  "safety_class": "normal",
  "design_pressure_mpa": 28,
  "code_values": {
    "standard": "Made-up Code",
    "edition": "2030",
    "clause": "1.2",
    "values": [
      {
        "field": "gamma_sc",
        "value": 1.138,
        "unit": "dimensionless"
      },
      {
        "field": "gamma_m",
        "value": 1.2,
        "unit": "dimensionless"
      },
      {
        "field": "gamma_inc",
        "value": 1.1,
        "unit": "dimensionless"
      },
      {
        "field": "alpha_u",
        "value": 0.96,
        "unit": "dimensionless"
      }
    ]
  }
}
```

Part of the result:

```json
{
  "statement": "Values supplied by the user from Made-up Code 2030, clause 1.2. Not checked by AceEngineer.",
  "summary": "allowable_design_pressure_mpa is 27.67 with the supplied values and 28.88 with ours (-4.167 %). Main cause: gamma_m. Values that differ: gamma_m.",
  "with_supplied_values": {
    "code": {
      "standard": "Made-up Code",
      "edition": "2030",
      "clause": "1.2"
    },
    "verdicts": [
      {
        "field": "design_pressure_within_allowable",
        "value": false,
        "rests_on": "values supplied by the user, not checked by AceEngineer"
      }
    ],
    "allowable_design_pressure_mpa": 27.6729638531535
  },
  "with_our_values": {
    "allowable_design_pressure_mpa": 28.876136194594963,
    "design_pressure_within_allowable": true
  },
  "differences": [
    {
      "quantity": "allowable_design_pressure_mpa",
      "with_supplied_values": 27.6729638531535,
      "with_our_values": 28.876136194594963,
      "difference": -1.2031723414414621,
      "difference_percent": -4.166666666666686,
      "main_cause": "gamma_m"
    },
    {
      "quantity": "burst_resistance_mpa",
      "with_supplied_values": 41.56921938165306,
      "with_our_values": 41.56921938165306,
      "difference": 0,
      "difference_percent": 0,
      "main_cause": null
    },
    {
      "quantity": "design_pressure_to_allowable",
      "with_supplied_values": 1.0118178937602027,
      "with_our_values": 0.9696588148535275,
      "difference": 0.04215907890667525,
      "difference_percent": 4.347826086956537,
      "main_cause": "gamma_m"
    }
  ],
  "changed_values": [
    {
      "field": "gamma_m",
      "unit": "dimensionless",
      "supplied": 1.2,
      "ours": 1.15,
      "results_if_only_this_changes": {
        "allowable_design_pressure_mpa": 27.6729638531535,
        "burst_resistance_mpa": 41.56921938165306,
        "design_pressure_to_allowable": 1.0118178937602027
      }
    }
  ]
}
```

The hand calculation gives f_cb = 450 x 0.96 = 432 MPa and p_b = 2 x 0.02 / 0.48 x 432 x 2 / √3 = 41.57 MPa. The allowable design pressure is 41.57 / (1.1 x 1.2 x 1.138) = 27.67 MPa with the made-up factor and 41.57 / (1.1 x 1.15 x 1.138) = 28.88 MPa with ours.
