# Circulation time and equivalent circulating density

`circulation_time_and_ecd` estimates three fluid transit times and the
equivalent circulating density (ECD) for one steady pump rate. In the field
example, fluid takes 15 minutes from the bit to the wellhead and another
half minute to reach the sample point. The ECD at the bit is 11 ppg.

**Screening result. Verify with a qualified engineer before use.**

## Inputs and limits

Supply exactly one group, `field` or `si`, with all eight finite numbers.
Use volumes for the actual flow path. The ECD calculation needs the true
vertical depth (TVD) of the point of interest, even in a deviated well.

| Input | Field | SI | Basis |
|---|---|---|---|
| `pipe_volume` | bbl | m³ | Inside the drillstring from surface to bit |
| `annular_volume` | bbl | m³ | Bit to wellhead |
| `return_line_volume` | bbl | m³ | Wellhead to sample point, zero at the wellhead |
| `volume_per_stroke` | bbl/stroke | m³/stroke | Delivered volume after pump losses |
| `spm` | strokes/min | strokes/min | Constant stroke rate |
| `mud_weight` | ppg | kg/m³ | Uniform mud density |
| `tvd` | ft | m | Vertical depth below the surface datum |
| `annular_pressure_loss` | psi | kPa | Annular friction from that depth to surface at this rate |

Table 1. All inputs must be positive except return-line volume and annular
pressure loss, which may be zero. Supply the pressure loss separately.
Exclude losses across the drillstring, motor and bit. A change of rate
requires a new loss estimate.

The fluid fills the system. Each trip takes volume divided by delivered
volume per stroke, then divided by strokes per minute. Keep fractional
strokes. Surface-to-bit uses the pipe volume. Bottoms-up uses the annulus.
Lag starts at the bit and includes the annulus and return line.

- Fluid transit excludes losses and cuttings slip. Cuttings arrival is not established.
- Use only annular friction loss at the stated pump rate. Fracture margin and well control are not established.
- Zero annular pressure loss makes ECD equal to mud weight. Verify the zero loss at this pump rate.

## Field example

```json
{
  "field": {
    "pipe_volume": 20,
    "annular_volume": 75,
    "return_line_volume": 2.5,
    "volume_per_stroke": 0.1,
    "spm": 50,
    "mud_weight": 10,
    "tvd": 5000,
    "annular_pressure_loss": 260
  }
}
```

At 0.1 bbl/stroke, the three trips of 20, 75 and 77.5 bbl take 200, 750
and 775 strokes. At 50 strokes/min these take 4, 15 and 15.5 min. Using
the rounded field coefficient of 0.052 psi/ft per ppg, the ECD is
10 + 260 / (0.052 × 5,000) = 11 ppg.

```json
{
  "surface_to_bit_strokes": 200,
  "surface_to_bit_min": 4,
  "bottoms_up_strokes": 750,
  "bottoms_up_min": 15,
  "lag_strokes": 775,
  "lag_min": 15.5,
  "ecd": 11,
  "ecd_unit": "ppg"
}
```

## SI example

```json
{
  "si": {
    "pipe_volume": 1.25,
    "annular_volume": 5,
    "return_line_volume": 0.25,
    "volume_per_stroke": 0.02,
    "spm": 25,
    "mud_weight": 1000,
    "tvd": 100,
    "annular_pressure_loss": 98.0665
  }
}
```

Dividing 1.25, 5 and 5.25 m³ by 0.02 m³/stroke gives 62.5, 250 and
262.5 strokes. At 25 strokes/min these take 2.5, 10 and 10.5 min. Use
standard gravity 9.80665 m/s² and convert kPa to Pa. The ECD is
1,000 + 98.0665 × 1,000 / (9.80665 × 100) = 1,100 kg/m³.
The rounded field coefficient can give a slightly different ECD after
unit conversion.

```json
{
  "surface_to_bit_strokes": 62.5,
  "surface_to_bit_min": 2.5,
  "bottoms_up_strokes": 250,
  "bottoms_up_min": 10,
  "lag_strokes": 262.5,
  "lag_min": 10.5,
  "ecd": 1100,
  "ecd_unit": "kg/m³"
}
```

## Method and review

[digitalmodel #5502](https://github.com/vamseeachanta/digitalmodel/pull/5502)
provides [rig_calcs.circulation_times and rig_calcs.ecd](https://github.com/vamseeachanta/digitalmodel/blob/59d4a817607bc91fb3e852a58356cd2cd69dc93b/src/digitalmodel/well/drilling/rig_calcs.py).
The engine cites *Fluid Facts Engineering Handbook* (Baker Hughes), chapter 5,
equations 5-8 through 5-14 for volumes and circulation (assumed: no publisher
copy or contents list was found, so the chapter and equation numbers are
taken from the engine docstring unchecked), and Bourgoyne et al.,
*Applied Drilling Engineering*, chapter 4 for circulating pressure.
The [Energy Glossary entry for ECD](https://glossary.slb.com/en/terms/e/equivalent_circulating_density)
also gives the field relation.

The default server excludes this draft. Use `MCP_DRAFT_TOOLS=1 npm run mcp:local`
for local review. With Python 3.12 and the matching digitalmodel checkout,
refresh only this draft using
`python scripts/mcp-parity/generate.py --digitalmodel ../digitalmodel --draft --tool circulation_time_and_ecd`.
Run `npm run test:mcp-parity`. Keep the hand cases independent. Release
requires a fresh comparison with the merged engine on main.
