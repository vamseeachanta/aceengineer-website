# `pipe_corrosion_b31g`

The example screens **accept** at MAOP 9 MPa. The predicted failure pressure is 18.343 MPa and the capped screening pressure is 13.196 MPa. Verify the applicable design factor and temperature derating before using this result. The screen alone cannot establish an operating limit.

## Inputs

Supply all seven finite numbers for one isolated axial corrosion defect under internal pressure. The MCP server also reads plain numeric text. It refuses missing fields, booleans, nulls, lists and malformed text.

| Field | Accepted range |
|---|---|
| `od_mm` | Outside diameter D above 0 and up to 10,000 mm |
| `wall_mm` | Nominal thickness t above 0 and up to 1,000 mm, strictly below D/2 |
| `depth_pct_wall` | Maximum depth as 0 to 80 % of t |
| `length_mm` | Axial length L above 0 and up to 100,000 mm |
| `smys_mpa` | Specified minimum yield strength S above 0 and up to 2,000 MPa |
| `maop_mpa` | Maximum allowable operating pressure above 0 and up to 1,000 MPa |
| `safety_factor` | Divisor Fs from 1.39 to 100. No default applies. |

The [Oak Ridge report, sections 3.5 and 3.6](https://info.ornl.gov/sites/publications/Files/Pub126720.pdf#page=41) gives a minimum factor of 1.39 for original B31G at operating stresses up to 72 % of SMYS. The tool refuses any smaller factor, including 1.25 and 1/0.72 ≈ 1.388889. It never rounds a factor up to the minimum. With the assumed F = 1/Fs, entering 1.39 implies F ≈ 0.71942446. The cap therefore prevents acceptance above 72 % of SMYS.

## Method and limits

The [Oak Ridge report](https://info.ornl.gov/sites/publications/Files/Pub126720.pdf) describes original ASME B31G-1991 in sections 2.1–2.4 and 3.5. The calculation uses equations 2, 5, 6 and 8 as reported there. The ASME text was not checked directly.

- For z = L²/(Dt) ≤ 20, use the Folias factor M = √(1 + 0.8z), area fraction a = 2d/(3t) and reduction R = (1 − a)/(1 − a/M). For z > 20, use R = 1 − d/t.
- Failure pressure is P_f = 1.1 × S × (2t/D) × R. The engine divides P_f by Fs. This screen also caps that pressure at P = 2StFT/D, with F = 1/Fs and T = 1. Thus `safe_pressure_mpa` is min(P_f, 2St/D) / Fs. The field `safe_pressure_capped` tells whether the cap reduced the result.
- The screen uses design pressure as its basis even when established MAOP is higher. MAOP serves only as the comparison target. The tool does not select a pipeline class or cover temperature derating, interacting defects, bending, axial load, modified B31G or remaining life.

The first applicable condition governs. At the 80 % depth limit or with failure pressure below MAOP the screen returns `replace`. Otherwise it returns `repair` if the capped pressure is below MAOP and `accept` if it meets MAOP. Verdicts treat differences within 1e-9 relative as equality. A suspected unit error in strength or MAOP changes a passing verdict to `CHECK_UNITS`. The report then withholds the verdict, margin and both pressure comparisons until the units are confirmed.

The report plots the checked defect against its limits and omits the length sensitivity curve. Failure pressure can drop abruptly just above L = √(20Dt). A line between samples on opposite sides can overstate the pressure. Calculate each length separately.

## Worked example

**Prompt**

> A 323.85 mm pipe with a 9.525 mm wall, SMYS 358.5 MPa and MAOP 9.0 MPa has a corrosion defect 45 % of the wall deep and 150 mm long. With a safety factor of 1.39, what are its failure and safe pressures by the original ASME corrosion criterion?

**Arguments**

```json
{
  "od_mm": 323.85,
  "wall_mm": 9.525,
  "depth_pct_wall": 45,
  "length_mm": 150,
  "smys_mpa": 358.5,
  "maop_mpa": 9.0,
  "safety_factor": 1.39
}
```

**Result**

```json
{
  "failure_pressure_mpa": 18.34271754553716,
  "safe_pressure_mpa": 13.196199673048318,
  "pressure_cap_mpa": 15.171392297926367,
  "safe_pressure_capped": false,
  "length_parameter_z": 7.294132235323294,
  "branch": "short flaw",
  "folias_factor": 2.614441773736534,
  "flow_stress_mpa": 394.35,
  "verdict": "accept",
  "governing_condition": "safe pressure",
  "safe_pressure_to_maop": 1.4662444081164798
}
```

Here 2t/D = 1/17, z ≈ 7.294132 and M ≈ 2.614442. With a = 0.3 the failure pressure is 1.1 × (358.5/17) × 0.7/(1 − 0.3/M) ≈ 18.342718 MPa. Dividing by 1.39 gives 13.196200 MPa, below the design cap of 15.171392 MPa.

For this pipe, √(20Dt) ≈ 248.381612 mm. At both 250 mm and 310 mm, the long-flaw equation gives a failure pressure of 1.1 × (358.5/17) × 0.55 ≈ 12.758382 MPa. The screening pressure is 9.178692 MPa, so the screen calls for repair at MAOP 10 MPa.

| Change to this example | Capped screening pressure | Decision |
|---|---|---|
| 5 % deep, 400 mm long, MAOP 15.5 MPa, Fs = 1.39 | 15.171392 MPa, reduced from 15.854105 MPa | repair |
| Same shallow defect and MAOP, Fs = 1/0.60 | 12.652941 MPa | repair |
| Original defect, MAOP 12.5 MPa, Fs = 1/0.60 | 11.005631 MPa | repair |
| Original defect, MAOP 14 MPa, Fs = 1.39 | 13.196200 MPa | repair |
| Original defect, MAOP 14 MPa, Fs = 0.72, 1.25 or 1/0.72 | No pressure calculated | input refused |
| Original defect, MAOP 0.009 MPa, Fs = 1.39 | 13.196200 MPa | `CHECK_UNITS`, verdict withheld |

## Continual improvement

Check the pressure basis against a published worked example that specifies both design and temperature factors when one becomes available.
