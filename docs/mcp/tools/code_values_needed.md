# `code_values_needed`

Lists the values that a calculation takes from a code, for a user who works to an edition we do not have. For each value it gives the field name, the unit, the meaning, the ordinary range, the limits outside which it is refused, the chapter subject where it normally stands, and our value where we have one. It calculates nothing. The inputs that decide the list are optional: `detail_class` and `environment` for `sn_fatigue_life`, `safety_class` for `pipe_pressure_containment_dnv`, `b401_edition` for `cathodic_protection_anode_design`. `code_id` may name the code in place of `calculation`: DNV-RP-C203, DNV-ST-F101 or DNV-RP-B401, or an earlier number of the same code (DNVGL-RP-0005, DNVGL-RP-C203, DNVGL-ST-F101, DNV-OS-F101, DNVGL-RP-B401), in any case and with spaces or dots for hyphens. Any other code, such as NFPA 70 or ASME B31.3, is refused, because no calculation here takes values from it yet. [CODE_VALUES.md](../CODE_VALUES.md) shows the next step.

Prompt:

> I work to a later edition of DNV-RP-C203 than yours. Which values do you need from it to calculate the fatigue life of a class F weld in air?

Arguments:

```json
{
  "calculation": "sn_fatigue_life",
  "detail_class": "F",
  "environment": "air"
}
```

Result:

```json
{
  "calculation": "sn_fatigue_life",
  "standard_we_checked": "DNV-RP-C203",
  "edition_we_checked": "2011-10",
  "ordinary_range_basis": "AceEngineer judgement, not from a standard",
  "values": [
    {
      "field": "m1",
      "unit": "dimensionless",
      "meaning": "Slope of the S-N curve at the higher stress ranges",
      "ordinary_range": [
        3,
        5
      ],
      "refused_unless": "at least 1 and at most 10",
      "where_it_normally_stands": "Table of S-N curves for the environment, in the chapter on S-N curves",
      "our_value": 3
    },
    {
      "field": "log10_a1",
      "unit": "dimensionless",
      "meaning": "Base-10 logarithm of the curve constant of the first slope, for stress in MPa",
      "ordinary_range": [
        10,
        16
      ],
      "refused_unless": "at least 5 and at most 30",
      "where_it_normally_stands": "Table of S-N curves for the environment, in the chapter on S-N curves",
      "our_value": 11.855
    },
    {
      "field": "m2",
      "unit": "dimensionless",
      "meaning": "Slope of the S-N curve at the lower stress ranges",
      "ordinary_range": [
        4,
        6
      ],
      "refused_unless": "at least 1 and at most 25",
      "where_it_normally_stands": "Table of S-N curves for the environment, in the chapter on S-N curves",
      "our_value": 5
    },
    {
      "field": "log10_a2",
      "unit": "dimensionless",
      "meaning": "Base-10 logarithm of the curve constant of the second slope, for stress in MPa. Used below the knee stress; it must meet the first slope within 0.02",
      "ordinary_range": [
        12,
        20
      ],
      "refused_unless": "at least 5 and at most 100",
      "where_it_normally_stands": "Table of S-N curves for the environment, in the chapter on S-N curves",
      "our_value": 15.091
    },
    {
      "field": "slope_change_cycles",
      "unit": "cycles",
      "meaning": "Number of cycles at which the slope changes",
      "ordinary_range": [
        1000000,
        100000000
      ],
      "refused_unless": "at least 10000 and at most 1000000000",
      "where_it_normally_stands": "Table of S-N curves for the environment, in the chapter on S-N curves",
      "our_value": 10000000
    },
    {
      "field": "thickness_exponent_k",
      "unit": "dimensionless",
      "meaning": "Exponent of the thickness correction for the detail class. Zero is no correction",
      "ordinary_range": [
        0,
        0.3
      ],
      "refused_unless": "at least 0 and at most 1",
      "where_it_normally_stands": "Table of S-N curves, or the section on the thickness effect",
      "our_value": 0.25
    },
    {
      "field": "reference_thickness_mm",
      "unit": "mm",
      "meaning": "Thickness above which the correction applies",
      "ordinary_range": [
        16,
        32
      ],
      "refused_unless": "at least 1 and at most 200",
      "where_it_normally_stands": "Section on the thickness effect",
      "our_value": 25
    }
  ],
  "formulas": "log10 N = log10 a - m log10 S: log10_a1 and m1 at and above the knee stress of the first slope at slope_change_cycles, log10_a2 and m2 below it, or one slope in free corrosion. Above the reference thickness S is multiplied by (t / t_ref)^k. Damage is the sum of n / N.",
  "kept_from_our_method": [
    "No cap for low-cycle fatigue is applied. A stress range with fewer than 1e4 allowable cycles is outside the curve range: it is calculated and warned about, and no PASS is given.",
    "There is no fatigue limit. Free corrosion uses one slope throughout. In air and cathodically protected seawater, the second slope continues to the lowest stress range."
  ],
  "cannot_represent": "This tool puts the supplied values into the formulas of the edition we checked. If your edition uses another formula, or needs a value that is not listed, this tool cannot represent it and the result must not be used for that edition.",
  "next_step": "Read each value in the user's own document, in the chat with the user, and let the user confirm it. Then call the calculation with code_values: standard, edition, clause and the values, each with field, value and unit. Do not send the document or any of its text. Do not guess a value, and do not use our value in place of one that is missing."
}
```
