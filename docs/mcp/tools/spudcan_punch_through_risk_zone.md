# `spudcan_punch_through_risk_zone`

`spudcan_punch_through_risk_zone` gives the punch-through factor Fs = Qmax / VLo, the weak-layer ratio Rp = Qmin / VLo and the risk zone of a jack-up spudcan in strong-over-weak soil, from Hossain, Menzies, Bhardwaj and Wong (2025), "Factor of safety for assessing punch-through failure during installation and preloading of spudcan foundations", Jack-up conference 2025, Paper 13. Qmax is the peak capacity of the strong layer, Qmin the minimum capacity of the weak layer below it and VLo the maximum preload. Table 1 of the paper gives four zones: 1 High (Fs <= 1.00 and Rp <= 1.0), 2 Moderate to High (1.00 < Fs <= 1.35 and Rp <= 1.0), 3 Low to Moderate (1.35 < Fs <= 1.50 and Rp <= 1.0) and 4 Low (Fs > 1.50 and/or Rp > 1.0). When Qmin exceeds Qmax the profile is not strong over weak, the paper excludes the point (Fig. 5h), and the zone is not established. The zones are proposed for ISO 19905-4 and, as the paper states, not accepted by the full ISO committee. The tool does not compute Qmax or Qmin; they come from a load-penetration curve the caller supplies. It is a port of digitalmodel `geotechnical.spudcan_punch_through_risk.punch_through_risk_zone`, part of digitalmodel issue 7713. Education only, not site advice. The inputs below are Table 2, case history 1 of the paper.

Prompt:

> A spudcan load-penetration curve peaks at 27000 kN in the strong layer and falls to 21000 kN in the weak layer below; the maximum preload is 35500 kN. What are Fs and Rp, and which punch-through risk zone applies?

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

Fs is 0.761 and Rp is 0.592, the published 0.76 and 0.59 of Table 2 case history 1 to two decimals. Both lie in zone 1, High risk. In digitalmodel all 29 Table 2 case histories reproduce the published Fs and Rp within 0.005. The zone rates risk against a chart; it is not a site acceptance, and a High zone is not the sole basis to reject a jack-up (paper, Cautions).
