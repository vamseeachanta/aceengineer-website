# `surface_pressure_masp`

`surface_pressure_masp` screens the static maximum anticipated surface pressure (MASP) of a vertical well: shut-in with one influx at the bit, and partial and full evacuation of the column to hydrocarbon. It also gives the mudline differential with the riser displaced to sea water, the shoe-limited pressure and the influx and annulus volumes. It is a screening check, not a well-control approval or a casing, riser or BOP design.

| Input | Unit | Meaning |
|---|---|---|
| `water_depth_ft` | ft | Sea level to mudline |
| `air_gap_ft` | ft | Datum above sea level; 0 for a sea-level datum. The mudline is at WD + air gap |
| `total_depth_ft`, `shoe_depth_ft` | ft | True vertical depths from the datum |
| `mud_ppg` | ppg | Mud weight |
| `shoe_fg_ppg` | ppg | Fracture gradient at the shoe |
| `influx_height_ft`, `influx_ppg` | ft, ppg | Height and density of the influx at the bit |
| `seawater_ppg` | ppg | Sea-water density for the mudline differential |
| `overbalance_ppg` | ppg | Mud weight above pore pressure; pore pressure is g (MW - overbalance) TD |
| `fg_offset_ppg` | ppg | Added to the fracture gradient for the shoe-limited pressure |
| `hc_fraction` | - | Fraction of the column replaced by hydrocarbon in partial evacuation |
| `applied_psi` | psi | Pressure added at surface to the shut-in and mudline cases |
| `hole_in`, `pipe_od_in` | in | One annulus for both volumes; 0 pipe for open hole |

Every input is required and none has a default. The legacy workbook uses a hydrocarbon fraction of 0.33 and a shoe offset of +1 ppg; neither is a code value, and a positive offset raises the shoe limit, so the tool warns about it.

With g = 0.052 psi/ft per ppg and P_bh = g (MW - dMW_ob) TD:

- shut-in: P_s = P_bh - g ρ_i h_i - g MW (TD - h_i) + P_app;
- partial evacuation: P_bh - g TD (f_hc ρ_i + (1 - f_hc) MW);
- full evacuation: P_bh - g ρ_i TD;
- MASP is the largest of these three, and `governing_case` names it (the first of bit-equal values; at `hc_fraction` 1 the two evacuation cases can differ in the last bit, and either may then be named);
- mudline differential: P_bh - g ρ_i h_i - g MW (TD - h_i - Z_ml) - g ρ_sw WD + P_app;
- shoe-limited pressure: g D_shoe (FG + dFG - MW), a capacity at the shoe that is not part of MASP.

A shut-in balance, an evacuation column equal to MW - dMW_ob, or a mud weight equal to FG + dFG, each within 1e-9 relative, gives exactly 0 rather than a rounding residue, and an influx height equal to the hole below the mudline within the same tolerance is accepted.

`mud_column_holds_well` is true when the shut-in balance before the applied pressure is negative. Gas expansion and migration, temperature, circulation, deviation and equipment ratings are excluded. digitalmodel names Bourgoyne et al. (1986), API Std 53 and the IADC Drilling Manual without confirmed editions or clauses, so the reply carries no `edition_basis`.

Prompt:

> A vertical well in 5,000 ft of water reaches 20,000 ft TVD with the shoe at 15,000 ft. Mud is 14 ppg with 0.5 ppg overbalance; the fracture gradient at the shoe is 15 ppg. Take a 1,000 ft influx of 3 ppg at the bit, sea water 8.5 ppg and a hydrocarbon fraction of 0.33 in a 12.25 in hole with 5 in pipe; the air gap is 0 ft, the fracture-gradient offset 0 ppg and the applied pressure 0 psi. What is the MASP and which case governs?

Arguments:

```json
{
  "water_depth_ft": 5000,
  "air_gap_ft": 0,
  "total_depth_ft": 20000,
  "shoe_depth_ft": 15000,
  "mud_ppg": 14,
  "shoe_fg_ppg": 15,
  "influx_height_ft": 1000,
  "influx_ppg": 3,
  "seawater_ppg": 8.5,
  "overbalance_ppg": 0.5,
  "fg_offset_ppg": 0,
  "hc_fraction": 0.33,
  "applied_psi": 0,
  "hole_in": 12.25,
  "pipe_od_in": 5
}
```

Result:

```json
{
  "bottom_hole_psi": 14040.0,
  "shut_in_surface_psi": 52.0,
  "mud_column_holds_well": false,
  "mudline_differential_psi": 1482.0,
  "masp_partial_psi": 3255.2000000000007,
  "masp_full_psi": 10920.0,
  "masp_shoe_psi": 780.0,
  "shoe_broken_down": false,
  "influx_volume_bbl": 121.47998640780321,
  "annulus_below_mudline_bbl": 1822.1997961170482,
  "masp_psi": 10920.0,
  "governing_case": "full_evacuation"
}
```
