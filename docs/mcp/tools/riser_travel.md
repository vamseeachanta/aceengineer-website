# `riser_travel`

`riser_travel` screens the travel of a top-tensioned riser relative to the deck. It returns the demand in each direction and the stroke remaining to each stop. It implements digitalmodel `drilling_riser.heave_response.riser_travel`.

## Method and units

Use metres for length, offsets, motion amplitudes and available stroke. Give top tension T and axial stiffness EA in kN and uniform weight in water w in kN/m.

1. Add the steady and dynamic offsets to obtain X. A straight riser of length L drops by L − √(L² − X²). The reported steady drop is for comparison only.
2. Add the amplitudes of heave, tide and draft change. Down-travel is this sum plus the drop at X.
3. Bottom tension is T − wL. Static stretch is mean tension times L/EA, or (T − wL/2)L/EA. Up-travel is the amplitude sum plus stretch only when the riser is untensioned at mid-stroke.
4. Subtract each demand from its available stroke. Travel beyond either stop gives `FAIL`. Deckhand treats a demand within 1e-9 relative to the limit as at the stop. The numerical margins retain their signs. A suspect unit changes an otherwise passing verdict to `CHECK_UNITS`.

## Limits

The screen assumes constant top tension and linear elasticity. Combining coincident peaks can overstate travel when the motions are out of phase. It omits riser bending, tensioner stiffness and dynamic response. It gives no equipment or design approval.

Length must be 1–5,000 m, top tension 1–50,000 kN, weight in water 0–50 kN/m and EA 1–50,000,000 kN. Bottom tension must be positive. Each offset is 0–500 m and their sum must be less than L. Heave and draft change are each 0–30 m, tide is 0–10 m and each stroke is 0–50 m.

## Worked example

Prompt:

> A 1,828.8 m riser has a top tension of 4,000 kN, weighs 1.5 kN/m in water and has EA 8,000,000 kN. The platform offset is 54.864 m mean plus 36.576 m dynamic, heave 1.5 m, tide 0.5 m and draft change 1.0 m. The tensioner has 7.5 m of stroke each way and the riser is tensioned at mid-stroke. What is the margin to each stop?

Arguments:

```json
{
  "length_m": 1828.8,
  "tension_kn": 4000,
  "weight_kn_m": 1.5,
  "riser_ea_kn": 8000000,
  "offset_mean_m": 54.864,
  "offset_dyn_m": 36.576,
  "heave_m": 1.5,
  "tide_m": 0.5,
  "draft_change_m": 1,
  "up_stroke_m": 7.5,
  "down_stroke_m": 7.5,
  "neutral": "tensioned"
}
```

Result:

```json
{
  "set_down_steady_m": 0.8231452493715996,
  "set_down_total_m": 2.28743053873292,
  "stretch_m": 0.60085224,
  "stretch_in_up_travel_m": 0,
  "bottom_tension_kn": 1256.8,
  "down_set_down_m": 2.28743053873292,
  "down_heave_m": 1.5,
  "down_tide_m": 0.5,
  "down_draft_m": 1,
  "up_heave_m": 1.5,
  "up_tide_m": 0.5,
  "up_draft_m": 1,
  "up_stretch_m": 0,
  "down_travel_m": 5.28743053873292,
  "up_travel_m": 3,
  "up_margin_m": 4.5,
  "down_margin_m": 2.21256946126708,
  "pass_fail": "PASS",
  "summary": "margin 4.500 m to the up stop and 2.213 m to the down stop"
}
```

## Hand checks

The two invented digitalmodel cases use w = 1.5 kN/m, EA = 8,000,000 kN and motion amplitudes totalling 1.5 + 0.5 + 1 = 3 m.

| Length and neutral basis | Top and bottom tension (kN) | Peak offset (m) | Drop (m) | Stretch (m) | Up margin (m) | Down margin (m) |
| --- | --- | --- | --- | --- | --- | --- |
| 1,828.8 m, tensioned | 4,000 and 1,256.8 | 91.44 | 2.287431 | 0.600852 | 7.5 − 3 = 4.500000 | 7.5 − 5.287431 = 2.212569 |
| 3,048 m, untensioned | 7,000 and 2,428 | 152.4 | 3.812384 | 1.796034 | 7.5 − 4.796034 = 2.703966 | 6.5 − 6.812384 = −0.312384 |

The first case passes. The second exceeds the down stop by 0.312384 m. Reducing the first case’s top tension to 2,000 kN gives 2,000 − 1.5 × 1,828.8 = −743.2 kN at the bottom, so the tool refuses the input.

## Continual improvement

Compare the coincident-peak estimate with time histories that measure platform motion and tensioner travel together.
