# `spudcan_punch_through_risk_zone`

For Table 2 case history 1, the spudcan falls in **zone 1 (High)**. This research screen alone cannot establish site suitability. The [2025 Jack-up conference paper 13](https://jack-up.citystgeorges.ac.uk/wp-content/uploads/2025/09/Jackup2025Paper13.pdf) reports that the full ISO committee had yet to accept these proposed zones for ISO 19905-4.

Use the load-penetration curve for one spudcan. Supply the strong layer's peak capacity Qmax, the underlying weak layer's minimum capacity Qmin and the maximum preload VLo in kN. The tool divides each capacity by VLo to obtain Fs = Qmax / VLo and Rp = Qmin / VLo. It compares the decimal loads before rounding the ratios for display.

| Table 1 zone | Risk | Condition |
| --- | --- | --- |
| 1 | High | Fs ≤ 1.00 and Rp ≤ 1.0 |
| 2 | Moderate to High | 1.00 < Fs ≤ 1.35 and Rp ≤ 1.0 |
| 3 | Low to Moderate | 1.35 < Fs ≤ 1.50 and Rp ≤ 1.0 |
| 4 | Low | Fs > 1.50 or Rp > 1.0 |

When Qmin exceeds Qmax, the profile falls outside the chart (Figure 5h) and the tool returns a null zone. The 1,000,000 kN maximum per input is an interface limit. The calculation follows digitalmodel `geotechnical.spudcan_punch_through_risk.punch_through_risk_zone`.

## Worked example

Prompt:

> A spudcan has a peak capacity of 27000 kN and a minimum capacity of 21000 kN under a maximum preload of 35500 kN. Calculate Fs, Rp and the punch-through risk zone.

Arguments:

```json
{
  "q_max_kn": 27000,
  "q_min_kn": 21000,
  "preload_kn": 35500
}
```

Result:

```json
{
  "fs": 0.7605633802816901,
  "rp": 0.5915492957746479,
  "zone": 1,
  "risk": "High",
  "strong_over_weak": true,
  "notes": []
}
```

Dividing 27 and 21 MN by 35.5 MN gives 0.76 and 0.59 to two decimal places, matching Table 2. Both ratios are below 1.0, so Table 1 gives zone 1. Check the supplied capacities against site data. The method excludes geohazards, previous footprints, consolidation during a preload halt and dynamic loads.

## Continual improvement

Recheck the zone limits and the worked cases when the proposed guidance changes.
