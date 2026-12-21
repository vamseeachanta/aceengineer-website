# Pump output and system volumes

`pump_output_and_system_volumes` estimates pump delivery, flow and fluid
inventory. In the field example the pump delivers 0.094423 bbl/stroke.
The string holds 1.749 bbl and the annulus holds 9.034 bbl. Use these
three quantities at full precision with the same stroke rate in
[Circulation time and ECD](circulation_time_and_ecd.md).

**Screening result. Verify with a qualified engineer before use.**

## Inputs

Give one complete `field` or `si` group. Supply either `pump` with geometry
and efficiency or a known `volume_per_stroke` after losses. Give the stroke
rate, at least one section and active surface volume in both cases. All
numbers must be finite. Split the measured length at each size change.

| Input | Field | SI | Check |
|---|---|---|---|
| `pump.kind` | triplex or duplex | same | Single-acting triplex or double-acting duplex |
| `pump.liner`, `pump.stroke` | in | mm | Positive bore and stroke |
| `pump.rod_diameter` | in | mm | Required for duplex only, positive and smaller than the liner |
| `pump.efficiency` | fraction | fraction | Above 0 and at most 1 |
| `volume_per_stroke` | bbl/stroke | m³/stroke | Positive known delivery, omit the pump group |
| `spm` | strokes/min | strokes/min | Zero or positive |
| `sections[].length` | ft | m | Positive measured length along the well |
| `sections[].hole_diameter`, `pipe_od`, `pipe_id` | in | mm | Nominal hole diameter or casing ID > pipe OD > pipe ID > 0 |
| `sections[].washout_factor` | ratio | ratio | Gross volume divided by nominal volume, at least 1 |
| `surface_volume` | bbl | m³ | Zero or positive, include any active return line once |

Table 1. Enter 1 for gauge hole or casing. A washout factor of 1.125 adds
12.5% to gross volume. Check clearance at nominal size. The factor leaves
pipe bore and displacement unchanged.

## Field triplex

```json
{
  "field": {
    "pump": { "kind": "triplex", "liner": 6, "stroke": 12, "efficiency": 0.9 },
    "spm": 100,
    "sections": [
      { "length": 100, "hole_diameter": 10, "pipe_od": 5, "pipe_id": 4, "washout_factor": 1 },
      { "length": 50, "hole_diameter": 8, "pipe_od": 6, "pipe_id": 2, "washout_factor": 1.125 }
    ],
    "surface_volume": 20
  }
}
```

Three pistons deliver 3 × 9π × 12 × 0.9 = 291.6π in³/stroke.
A petroleum barrel holds 42 × 231 = 9,702 in³. Flow is
291.6π × 100 / 231 = 396.58 US gal/min.

For a foot of length, multiply squared diameters by K = 3π / 9,702.
The second section contributes 8² × 1.125 = 72 in² before deducting
6² in² for the pipe. Weighted by length, the gross hole holds 13,600K,
the bore 1,800K and the annulus 9,300K bbl. The open and closed ends
displace 2,500K and 4,300K bbl respectively. The active system holds
20 + 11,100K = 30.783 bbl.

## SI duplex

```json
{
  "si": {
    "pump": { "kind": "duplex", "liner": 200, "stroke": 300, "efficiency": 0.8, "rod_diameter": 100 },
    "spm": 50,
    "sections": [
      { "length": 100, "hole_diameter": 200, "pipe_od": 100, "pipe_id": 80, "washout_factor": 1.2 }
    ],
    "surface_volume": 3
  }
}
```

Each double-acting piston sweeps 0.01π m² on one side and 0.0075π m²
on the rod side. Delivery is 2 × 0.0175π × 0.3 × 0.8 = 0.0084π m³/stroke.
At 50 strokes/min, flow is 420π = 1,319.47 L/min. Over 100 m the gross
hole, bore and annulus hold 1.2π, 0.16π and 0.95π m³. The open and closed
ends displace 0.09π and 0.25π m³ respectively. The active system holds
3 + 1.11π = 6.487 m³.

## Using the results

`section_capacities` follows input order. Each row gives gross hole,
pipe bore, annulus and both displacements per unit length in bbl/ft or
m³/m. The six volume results cover the whole string. Closed-end
displacement includes the bore. Open-end displacement measures the steel.
Only `total_volume` includes active surface volume.

Carry `pipe_volume`, `annular_volume`, `volume_per_stroke` and positive
`spm` into the matching circulation group. Supply the wellhead-to-sampler
volume separately for lag, along with mud weight, true vertical depth
and the annular friction loss at that rate for ECD.

- Actual pump efficiency is not established without pump data. Check delivered volume per stroke under operating conditions.
- Actual washout is not established by nominal diameters. Check each measured interval against caliper or casing data.
- Use pipe and annular volumes for circulation time. Surface volume and tripping displacements are separate.
- Zero strokes/min gives zero flow. Circulation time is not established until the pump runs.

For known delivery, 0.1 bbl/stroke at 50 strokes/min gives 210 US gal/min.
At 55 strokes/min it gives 231 US gal/min. The 10% sensitivity follows
directly from flow proportional to rate with delivery held fixed. Relative
sensitivity at zero flow is **not established**.

## Method and local review

[digitalmodel #5502](https://github.com/vamseeachanta/digitalmodel/pull/5502)
provides [the rig-site pump and volume functions](https://github.com/vamseeachanta/digitalmodel/blob/59d4a817607bc91fb3e852a58356cd2cd69dc93b/src/digitalmodel/well/drilling/rig_calcs.py).
The engine cites *Fluid Facts Engineering Handbook*, chapter 5, equations
5-8 through 5-14. The handbook edition is **not established**.
[NIST Handbook 44, Appendix C](https://www.nist.gov/system/files/documents/2025/12/30/appc-26-HB44-20251222.pdf)
gives the volume and length conversions.

The default server excludes this draft. Run `MCP_DRAFT_TOOLS=1 npm run mcp:local`
for local review. The last text item gives the draft report reference,
the first 12 hexadecimal digits of the review digest. Save the successful
reply as `result.json` and run
`MCP_DRAFT_TOOLS=1 node scripts/mcp-report.js result.json report.html`.
The report shows the same reference. A positive stroke rate and matching
local code allow a flow plot. Nothing is uploaded.

With Python 3.12 and the pinned engine checkout, run
`python scripts/mcp-parity/generate.py --digitalmodel ../digitalmodel --draft --tool pump_output_and_system_volumes`
and `npm run test:mcp-parity`. Keep the hand cases independent. Compare
again with the merged engine before release.
