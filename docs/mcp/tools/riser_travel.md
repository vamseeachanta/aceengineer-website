# `riser_travel`

`riser_travel` returns the travel of a top-tensioned riser at the tensioner and the margin to each stop. Down-travel is the set-down from the platform offset, L − √(L² − X²) for a straight riser of fixed length, plus heave, tide and draft change. Up-travel is heave, tide and draft change, plus the static stretch (T_top L − w L²/2) / EA when the riser is untensioned at mid-stroke. All parts are shown and add arithmetically, an upper bound. A negative margin reads FAIL in words. Inputs are SI with forces in kN. The tool is for screening and approves no design. Port of digitalmodel `drilling_riser.heave_response.riser_travel`.

Prompt, with invented values:

> A 1828.8 m riser has a top tension of 4000 kN, weighs 1.5 kN/m in water and has EA 8,000,000 kN. The platform offset is 54.864 m mean plus 36.576 m dynamic, heave 1.5 m, tide 0.5 m and draft change 1.0 m. The tensioner has 7.5 m of stroke each way and the riser is tensioned at mid-stroke. What is the margin to each stop?

Arguments:

```json
{
  "length_m": 1828.8,
  "tension_kn": 4000,
  "weight_kn_m": 1.5,
  "ea_kn": 8000000,
  "offset_mean_m": 54.864,
  "offset_dyn_m": 36.576,
  "heave_m": 1.5,
  "tide_m": 0.5,
  "draft_m": 1,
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
  "verdict": "PASS: margin 4.500 m to the up stop and 2.213 m to the down stop"
}
```
