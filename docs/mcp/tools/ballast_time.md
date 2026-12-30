# `ballast_time`

`ballast_time` returns the time to ballast or deballast a volume with a number of pumps running in parallel at a constant flow each, t = V / (n q), or the flow each pump must deliver to move the volume in a target time, q = V / (n t). Supply `transfer_volume_m3` and exactly one of `pump_flow_m3_h` (per pump) and `target_time_h`; `number_of_pumps` defaults to 1. There is no pump curve, head change or tank venting. List and trim during the transfer and the suction NPSH check are not established by this tool. It is a port of digitalmodel `process_piping.floater_screen.ballast_time`, time and duty only.

Prompt:

> A floater must move 12,000 cubic metres of ballast with 2 pumps of 1,500 cubic metres per hour each. How long does it take?

Arguments:

```json
{
  "transfer_volume_m3": 12000,
  "number_of_pumps": 2,
  "pump_flow_m3_h": 1500
}
```

Result:

```json
{
  "transfer_volume_m3": 12000.0,
  "number_of_pumps": 2,
  "pump_flow_m3_h": 1500.0,
  "time_h": 4.0
}
```

Warning: list and trim during the transfer not established: hydrostatics, tanks and fill steps are not inputs of this tool

Two pumps of 1,500 m3/h move 3,000 m3/h together, so 12,000 m3 takes 4.0 h. The time is a constant-flow screen, not a pump-curve result.
