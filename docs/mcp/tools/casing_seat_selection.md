# `casing_seat_selection`

`casing_seat_selection` picks casing seat depths of a vertical well bottom-up from pore and fracture pressure profiles, as equivalent mud weights. For each section it gives the mud weight, the required fracture gradient, the fracture gradient at the shoe, the static shoe margin and the zero-volume kick intensity. It is a screening check, not an operational casing programme or a well-control approval.

| Input | Unit | Meaning |
|---|---|---|
| `depths_ft` | ft | True vertical depths of the profile knots, strictly increasing, 2 to 50 knots |
| `pore_ppg`, `fracture_ppg` | ppg | Pore and fracture EMW at each knot, linear between knots; fracture not below pore |
| `td_ft` | ft | Total depth, below the first knot and not below the last |
| `trip_margin_ppg` | ppg | Mud weight above pore pressure at each section bottom |
| `kick_margin_ppg` | ppg | Fracture EMW required above the mud weight at the shoe |

All six inputs are required. Give three equal-length lists of 2 to 50 knots and three scalars. The server accepts finite numbers, plain numeric text and lists encoded as JSON text. Depths range from 0 to 40,000 ft TVD. Both EMWs must be positive and at most 30 ppg. Each margin ranges from 0 to 10 ppg.

## How the tool selects seats

1. Start at TD. Set MW = pore(bottom) + trip margin and required fracture EMW = MW + kick margin.
2. Walk up the linear segments to the shallowest shoe that holds this requirement all the way to the bottom. A fracture trough can set the shoe below the trough. Fracture EMW within 1e-9 relative of the requirement counts as meeting it, so binary rounding alone cannot lose an exact match.
3. Check each knot shallower than TD as the walk reaches it, including the profile top. If fracture EMW matches pore EMW plus both margins within the same tolerance and pore EMW rises immediately below the knot, the tool refuses the profile and names the depth. At exact equality the mud needed just below the knot would exceed the strength at the knot.
4. Repeat from the shoe until the profile top holds the requirement. The final section has criterion `profile_top`. Other criteria determine shallower strings.

For example, take pore EMW of 8.6, 9.3 and 10.8 ppg and fracture EMW of 11, 10.1 and 13 ppg at 0, 5,000 and 10,000 ft. With TD 10,000 ft, trip margin 0.3 and kick margin 0.5 ppg, the requirement at 5,000 ft is 9.3 + 0.3 + 0.5 = 10.1 ppg. Below that knot pore EMW rises by 1.5 ppg while fracture EMW rises by 2.9 ppg. The successive offsets from 5,000 ft would be 5000 × (15/29)^n ft for each positive integer n. They stay positive. The tool refuses the profile at the 5,000 ft knot.

Separately, the tool refuses a seat section shorter than 1 ft and names the bottom and proposed shoe. This screening choice can reject an open window if pore or fracture EMW changes sharply or TD is just below a seat. The final section to the profile top is exempt. The tool also refuses a bottom that cannot hold MW plus the kick margin and a higher pore peak that loses the trip margin.

## Using the results

Each section reports its upper boundary as `shoe_tvd_ft`. For each seat, the static shoe margin is 0.052 D_shoe (FG_shoe − MW) psi and zero-volume kick intensity KI_0 is D_shoe (FG_shoe − MW) / D_bottom ppg.

For kick volume, give `casing_kick_tolerance` the shoe and bottom depths, fracture EMW at the shoe, MW and bottom pore EMW (MW minus `trip_margin_ppg`), plus hole size, pipe size and influx data. The selection excludes riser margin, deviation, gas expansion, temperature, casing strength and other setting-depth criteria.

The tool ports digitalmodel `well.drilling.casing_seats.select_casing_seats`. Revision d151e0f7 compares raw floats, which can add an unnecessary seat or refuse a valid profile at equality. It refuses the 5,000 ft example above. This tool checks the knot directly and applies the separate 1 ft limit. The five parity cases agree within the fixture tolerances. No standard clause or edition is established for the method, so the reply carries no `edition_basis`.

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
      "shoe_tvd_ft": 9000,
      "bottom_ft": 15000,
      "mud_weight_ppg": 14.5,
      "required_fracture_ppg": 15,
      "fracture_at_shoe_ppg": 15,
      "criterion": "fracture_gradient",
      "shoe_margin_psi": 234,
      "zero_volume_kick_intensity_ppg": 0.3
    },
    {
      "shoe_tvd_ft": 4000.0000000000005,
      "bottom_ft": 9000,
      "mud_weight_ppg": 11.9,
      "required_fracture_ppg": 12.4,
      "fracture_at_shoe_ppg": 12.4,
      "criterion": "fracture_gradient",
      "shoe_margin_psi": 104,
      "zero_volume_kick_intensity_ppg": 0.22222222222222224
    },
    {
      "shoe_tvd_ft": 0,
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

## Continual improvement

Compare future engine revisions on sharp gradient changes and exact equality at knots, including the profile top.
