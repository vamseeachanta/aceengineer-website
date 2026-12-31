# `casing_seat_selection`

`casing_seat_selection` picks casing seat depths of a vertical well bottom-up from pore and fracture pressure profiles, as equivalent mud weights. For each section it gives the mud weight, the required fracture gradient, the fracture gradient at the shoe, the static shoe margin and the zero-volume kick intensity. It is a screening check, not an operational casing programme or a well-control approval.

| Input | Unit | Meaning |
|---|---|---|
| `depths_ft` | ft | True vertical depths of the profile knots, strictly increasing, 2 to 50 knots |
| `pore_ppg`, `fracture_ppg` | ppg | Pore and fracture EMW at each knot, linear between knots; fracture not below pore |
| `td_ft` | ft | Total depth, below the first knot and not below the last |
| `trip_margin_ppg` | ppg | Mud weight above pore pressure at each section bottom |
| `kick_margin_ppg` | ppg | Fracture EMW required above the mud weight at the shoe |

Every input is required and none has a default.

From each section bottom, starting at TD:

- MW = pore(bottom) + trip margin, and the required fracture EMW is MW + kick margin;
- the shoe is the shallowest depth below which the fracture EMW is at least the requirement all the way to the bottom, found on the exact linear segments, so a fracture trough lower in the section sets the shoe below it. A fracture EMW within 1e-9 (relative) of the requirement counts as meeting it, so a value exactly equal to MW + kick margin is not lost to binary rounding (9.3 + 0.5 + 0.3 gives 10.100000000000001 in floats);
- a seat section shorter than 1 ft is refused, naming the depth where the window closes. Where the window is only exactly met at a depth (for example pore 9.3 + trip 0.3 + kick 0.5 = 10.1 = FG at 5,000 ft), the exact seats are 5000 + 5000 x (15/29)^n ft and converge on that depth without passing it; without this limit the tolerance above would let the walk jump the depth after dozens of seats. The 1 ft limit is a screening choice of this tool, not a standard;
- the next section starts at that shoe, until the profile top holds the requirement (criterion `profile_top`, which is not a seat: shallower strings are set by other criteria);
- for each seat, shoe margin = 0.052 D_shoe (FG_shoe - MW) psi and zero-volume kick intensity KI_0 = D_shoe (FG_shoe - MW) / D_bottom ppg.

A bottom where the fracture EMW cannot hold MW + kick margin, and a pore peak higher in a section that loses the trip margin, are refused by name. The kick volume of a seat needs a hole and pipe size and an influx: `casing_kick_tolerance` gives it for one section from the shoe depth, bottom depth, fracture EMW at the shoe and MW here, with pore EMW at the bottom = MW minus `trip_margin_ppg`. Riser margin, deviation, gas expansion, temperature, casing strength and other setting-depth criteria are excluded. The tool ports digitalmodel `well.drilling.casing_seats.select_casing_seats`. One difference: digitalmodel d151e0f7 compares the fracture EMW with the requirement as raw floats, so where they are exactly equal it can set a seat that is not needed or refuse a valid profile; this tool uses the tolerance above, as `casing_kick_tolerance` does, with the 1 ft section limit. Both refuse a window that is only exactly met at an interior depth: digitalmodel as no upward progress, this tool by the 1 ft limit. On the five parity cases the two agree to 1e-9 relative; no standard clause or edition is established for the method, so the reply carries no `edition_basis`.

Prompt:

> Pore pressure is 8.6, 9, 12 and 14 ppg and fracture pressure 10, 13, 15.5 and 17 ppg at 0, 5,000, 10,000 and 15,000 ft TVD. With TD 15,000 ft, a trip margin of 0.5 ppg and a kick margin of 0.5 ppg, where do the casing seats go?

Arguments:

```json
{
  "depths_ft": [
    0,
    5000,
    10000,
    15000
  ],
  "pore_ppg": [
    8.6,
    9,
    12,
    14
  ],
  "fracture_ppg": [
    10,
    13,
    15.5,
    17
  ],
  "td_ft": 15000,
  "trip_margin_ppg": 0.5,
  "kick_margin_ppg": 0.5
}
```

Result:

```json
{
  "seat_depths_ft": [
    9000,
    4000.0000000000005
  ],
  "section_count": 3,
  "casing_sections": [
    {
      "shoe_ft": 9000,
      "bottom_ft": 15000,
      "mud_weight_ppg": 14.5,
      "required_fracture_ppg": 15,
      "fracture_at_shoe_ppg": 15,
      "criterion": "fracture_gradient",
      "shoe_margin_psi": 234,
      "zero_volume_kick_intensity_ppg": 0.3
    },
    {
      "shoe_ft": 4000.0000000000005,
      "bottom_ft": 9000,
      "mud_weight_ppg": 11.9,
      "required_fracture_ppg": 12.4,
      "fracture_at_shoe_ppg": 12.4,
      "criterion": "fracture_gradient",
      "shoe_margin_psi": 104,
      "zero_volume_kick_intensity_ppg": 0.22222222222222224
    },
    {
      "shoe_ft": 0,
      "bottom_ft": 4000.0000000000005,
      "mud_weight_ppg": 9.42,
      "required_fracture_ppg": 9.92,
      "fracture_at_shoe_ppg": 10,
      "criterion": "profile_top",
      "shoe_margin_psi": null,
      "zero_volume_kick_intensity_ppg": null
    }
  ]
}
```
