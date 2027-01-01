# `cement_volumes`

`cement_volumes` sizes a primary cement job for one casing string in one hole size: the slurry for the annulus from a target top of cement to the shoe, the annular excess the user gives, the shoe-track slurry left inside the casing below the float collar, the spacer for a given length in the annulus and the displacement to the float collar. Given a slurry volume, it also returns the top of cement that volume reaches. It is a geometry check, not a cement job design or barrier verification.

| Input | Unit | Meaning |
|---|---|---|
| `hole_in` | in | Hole diameter, one size from surface to the shoe |
| `casing_od_in`, `casing_id_in` | in | Casing outside and inside diameters |
| `shoe_ft`, `collar_ft` | ft | Measured depths of the shoe and the float collar along the casing |
| `excess` | fraction | Increase of the nominal annular capacity, for example 0.2 for 20 % |
| `toc_ft` | ft | Target top of cement, measured depth |
| `spacer_ft` | ft | Spacer length in the annulus |
| `slurry_bbl` | bbl | Optional: a slurry volume to turn into a top of cement |

Every input except `slurry_bbl` is required and none has a default.

Capacity is (π/4) d² × 12 / (42 × 231) bbl/ft with d in inches. The annulus uses (D_hole - D_od)(D_hole + D_od) times (1 + excess); the casing bore uses D_id² without excess.

- total slurry = nominal annulus from `toc_ft` to `shoe_ft` + its excess + shoe track (bore from `collar_ft` to `shoe_ft`);
- spacer = effective annular capacity × `spacer_ft`;
- displacement = bore capacity × `collar_ft`, ending at the float collar and excluding surface lines;
- top of cement from `slurry_bbl` = `shoe_ft` - (slurry - shoe track) / effective annular capacity. A volume that cannot fill the shoe track, or that exceeds the track plus the annulus to surface, is refused.

Fluids are incompressible, displacement is complete and nothing is lost. Multi-section annuli, rat hole, liner laps, mixing, contamination, bond quality and placement pressures are excluded. The method is geometry only, so the reply carries no `edition_basis`.

Prompt:

> A casing of 9.625 in OD and 8.681 in ID is set at 10,000 ft MD in a 12.25 in hole with the float collar at 9,920 ft. With an annular excess of 0.2, a target top of cement at 8,000 ft and 500 ft of spacer in the annulus, how much slurry, spacer and displacement are needed?

Arguments:

```json
{
  "hole_in": 12.25,
  "casing_od_in": 9.625,
  "casing_id_in": 8.681,
  "shoe_ft": 10000,
  "collar_ft": 9920,
  "excess": 0.2,
  "toc_ft": 8000,
  "spacer_ft": 500
}
```

Result:

```json
{
  "nominal_annular_slurry_bbl": 111.56223911895572,
  "annular_excess_bbl": 22.312447823791146,
  "shoe_track_bbl": 5.856516302631603,
  "total_slurry_bbl": 139.73120324537845,
  "spacer_bbl": 33.46867173568671,
  "displacement_to_bump_bbl": 726.2080215263188
}
```
