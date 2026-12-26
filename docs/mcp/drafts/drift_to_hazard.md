# `drift_to_hazard`

Estimate the time from towline failure to the first hazard on the free-drift track.
The draft gives the same time for a single tug and a pair under identical forcing.
Compare it with the time each arrangement needs to regain control, including arrest.
In the [wet-tow example](https://github.com/vamseeachanta/digitalmodel/blob/9a662ea0d3ef6a3d1e1022f7bb9cc93ef431f130/docs/domains/ship-design/tug/jackup-wet-tow.md),
contact at 30 min precedes a 40 min pickup by 10 min. A 3 min takeover leaves
27 min. These are hand comparisons. The tool gives no tug selection or pass verdict.

**Screening result. Verify with a qualified engineer before use.**

## Inputs and limits

Supply all eight numbers. Resolve current, wind and wave drift into components
**towards** east and north in m/s. West and south are negative. Reverse the
direction of a wind reported as coming from a compass point. Wave drift is an
independent velocity contribution. Avoid counting drift already in the current.

Supply the wind drift factor as a fraction from 0 to 1. The draft limits it to
this range to catch percentages entered as fractions. The first hazard distance
must be positive and measured in metres along the resulting track. If a forcing
changes, check the track and distance again. The tool has no chart or position data.

## Worked example

> After a line parts, current is 0.5 m/s east, wind 15 m/s east and wave drift 0.2 m/s east. All north components are 0. Use a wind factor of 0.02 and a hazard 1800 m east.

```json
{
  "current_east_m_s": 0.5,
  "current_north_m_s": 0,
  "wind_east_m_s": 15,
  "wind_north_m_s": 0,
  "wind_drift_factor": 0.02,
  "wave_east_m_s": 0.2,
  "wave_north_m_s": 0,
  "hazard_distance_m": 1800
}
```

The eastward speed is 0.5 + 0.02 × 15 + 0.2 = 1 m/s. Bearing is clockwise from
north, so due east is 90°. At 60 m/min the tow covers 1,800 m in 30 min.

```json
{
  "east_m_s": 1,
  "north_m_s": 0,
  "speed_m_s": 1,
  "bearing_deg": 90,
  "hazard_min": 30
}
```

Warning: Verify the hazard lies on the calculated track. Recovery time, residual tug control and clearance are not established.

At zero net speed the bearing and arrival time are both `null`. The response
warns that a change in forcing can restore drift. Near cancellation, small
changes in the components can strongly affect both time and direction.

## Method and review

See the [candidate assessment](tow-and-drilling.md) for the scope of the
separate pull, gear, weather and stability checks.

[drift_to_hazard](https://github.com/vamseeachanta/digitalmodel/blob/9a662ea0d3ef6a3d1e1022f7bb9cc93ef431f130/src/digitalmodel/tug/jackup_wet_tow.py)
uses [constant advection](https://github.com/vamseeachanta/digitalmodel/blob/9a662ea0d3ef6a3d1e1022f7bb9cc93ef431f130/src/digitalmodel/data_systems/drift_trajectory.py)
plus wave drift. Sum the vectors before taking the magnitude. Divide distance by
speed and convert seconds to minutes. This assumes immediate, steady translation
without yaw or braking. The engine cites DNV-ST-N001 (December 2023) §11.13.13
for recovery context only. Compliance is not established.

Run `MCP_DRAFT_TOOLS=1 npm run mcp:local` for review. The normal catalog excludes
drafts. The parity fixture records the unmerged engine commit. To refresh it with
the matching Python 3.12 checkout, run
`python scripts/mcp-parity/generate.py --digitalmodel ../digitalmodel --draft --tool drift_to_hazard`
and `npm run test:mcp-parity`. Before release, move the draft files into the
ordinary tool, example and fixture directories and regenerate parity from merged
digitalmodel main. Keep the hand calculations independent.
