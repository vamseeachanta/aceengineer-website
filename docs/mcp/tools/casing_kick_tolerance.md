# `casing_kick_tolerance`

`casing_kick_tolerance` screens the static kick tolerance of one open-hole section below a casing shoe: a vertical well with a single influx bubble at the bit. It is a screening check, not a casing programme or a well-control approval.

| Input | Unit | Meaning |
|---|---|---|
| `shoe_depth_ft`, `section_bottom_depth_ft` | ft | True vertical depths from one datum |
| `pore_emw_at_bottom_ppg` | ppg | Pore pressure at the section bottom |
| `fracture_emw_at_shoe_ppg` | ppg | Fracture gradient at the shoe, which must be the lowest in the open hole |
| `trip_margin_ppg` | ppg | Mud weight = pore + trip margin |
| `kick_margin_ppg` | ppg | The shoe must hold mud weight + kick margin |
| `kick_intensity_ppg` | ppg | Formation pressure in excess of the mud weight; 0 is a swabbed kick |
| `influx_density_ppg` | ppg | Influx density at bottom-hole conditions |
| `hole_diameter_in`, `pipe_diameter_in` | in | One annulus along the whole influx |
| `minimum_volume_bbl` | bbl | Smallest influx the section must tolerate |

Every input is required. The margins, kick intensity, influx density and minimum volume have no default, because they are decisions of the well design. The tool does not ask for the basis of each; record it with the result.

The influx height is H = (D_shoe (FG - MW) - D_bottom KI) / (MW - ρ_influx) in ft and the kick tolerance is H (D_hole² - D_pipe²) / 1029.4 in bbl. Three verdicts are returned:

- `shoe_margin_pass_fail`: the fracture gradient at the shoe is at least the mud weight plus the kick margin.
- `volume_pass_fail`: the kick tolerance is above zero and at least `minimum_volume_bbl`.
- `pass_fail`: PASS only when both pass.

A section with no tolerance has `no_tolerance` true and is a FAIL, also when `minimum_volume_bbl` is 0. When the influx would reach the shoe, the call is refused: the static shoe pressure then no longer rises with volume, so the method has no volume limit. That is neither a pass nor a fail.

Gas expansion, temperature, circulation, riser margin and deviation are excluded. No standard is cited: digitalmodel lists the citation of the method as still to be confirmed, so the reply carries no `edition_basis`.

Prompt:

> The casing shoe is at 8,800 ft and the 12.25 in section ends at 12,000 ft, both true vertical. Pore pressure at the bottom is 15 ppg and the fracture gradient at the shoe is 16 ppg. Use a trip margin and a kick margin of 0.5 ppg each, a kick intensity of 0.25 ppg, an influx of 2 ppg and 5 in pipe. Does the section tolerate a 10 bbl influx?

Arguments:

```json
{
  "shoe_depth_ft": 8800,
  "section_bottom_depth_ft": 12000,
  "pore_emw_at_bottom_ppg": 15,
  "fracture_emw_at_shoe_ppg": 16,
  "trip_margin_ppg": 0.5,
  "kick_margin_ppg": 0.5,
  "kick_intensity_ppg": 0.25,
  "influx_density_ppg": 2,
  "hole_diameter_in": 12.25,
  "pipe_diameter_in": 5,
  "minimum_volume_bbl": 10
}
```

Result:

```json
{
  "mud_weight_ppg": 15.5,
  "required_fracture_emw_ppg": 16.0,
  "shoe_margin_psi": 228.79999999999998,
  "zero_volume_kick_intensity_ppg": 0.36666666666666664,
  "open_hole_length_ft": 3200,
  "annular_capacity_bbl_ft": 0.12149067417913346,
  "influx_height_ft": 103.70370370370371,
  "kick_tolerance_bbl": 12.599032877836065,
  "minimum_volume_bbl": 10,
  "no_tolerance": false,
  "shoe_margin_pass_fail": "PASS",
  "volume_pass_fail": "PASS",
  "pass_fail": "PASS"
}
```
