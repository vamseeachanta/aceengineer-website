# `riser_travel`

`riser_travel` returns the travel a riser demands at the tensioner and the margin to each stop. Down-travel is the set-down of the riser top under the steady plus dynamic platform offset, with heave, tide and draft change; up-travel is heave, tide and draft change, plus the static stretch when the neutral position is given as untensioned. Each part is returned with the two totals, the available travel, the margin to each stop and the governing direction. A negative margin reads FAIL in words. The parts are added arithmetically, so their peaks are taken to coincide: an upper bound, not a time history. The result is a screening value; it checks no tensioner stiffness, recoil or dynamic response. The inputs below are invented.

Prompt:

> An invented riser is 1500 m long with an effective top tension of 3000000 N, weighs 1200 N per metre in water and has an axial stiffness of 2400000000 N. The platform sits 45 m off its mean position with another 15 m in waves. Heave is 3.5 m, the tide 1.2 m and the draft change 0.8 m, against 7.5 m of up travel and 9 m of down travel at the tensioner, measured from a tensioned neutral position. Give the travel in each direction and the margin to each stop.

Arguments:

```json
{
  "riser_length_m": 1500,
  "top_tension_n": 3000000,
  "weight_in_water_n_m": 1200,
  "axial_stiffness_n": 2400000000,
  "steady_offset_m": 45,
  "dynamic_offset_m": 15,
  "heave_amplitude_m": 3.5,
  "tide_amplitude_m": 1.2,
  "draft_change_m": 0.8,
  "up_travel_available_m": 7.5,
  "down_travel_available_m": 9,
  "neutral_position_basis": "tensioned"
}
```

Result:

```json
{
  "set_down_steady_m": 0.6751519433822175,
  "set_down_total_m": 1.2004803843844305,
  "static_stretch_m": 1.3125,
  "stretch_in_up_travel_m": 0,
  "bottom_tension_n": 1200000,
  "up_parts_m": {
    "heave_m": 3.5,
    "tide_m": 1.2,
    "draft_change_m": 0.8,
    "stretch_m": 0
  },
  "down_parts_m": {
    "set_down_m": 1.2004803843844305,
    "heave_m": 3.5,
    "tide_m": 1.2,
    "draft_change_m": 0.8
  },
  "up_travel_m": 5.5,
  "down_travel_m": 6.700480384384431,
  "up_travel_available_m": 7.5,
  "down_travel_available_m": 9,
  "up_margin_m": 2,
  "down_margin_m": 2.2995196156155693,
  "governing_direction": "up",
  "verdict": "PASS: margin 2.000 m to the up stop and 2.300 m to the down stop"
}
```

Warning: The static stretch is 1.3125 m and is not counted in the up-travel, because the neutral position is given as tensioned (the stretch is already taken up). Give untensioned where the stroke is measured on a slack riser.

The set-down is the vertical drop of the riser top, `L - sqrt(L^2 - X^2)`, for the steady and dynamic offsets added into one peak offset, because set-down is not linear in offset. The static stretch `static_stretch_m` is `(T_top L - w L^2 / 2) / EA` from Hooke's law with the effective tension falling linearly by the weight in water; it is counted in the up-travel only where `neutral_position_basis` is `untensioned`, because a tensioned neutral position has already taken it up. The bottom tension `T_top - w L` is returned as a check: a riser whose top tension does not carry its submerged weight is refused.
