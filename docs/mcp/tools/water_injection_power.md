# `water_injection_power`

`water_injection_power` returns the hydraulic power of a water-injection pump, P_h = Δp Q, and the shaft power at the pump efficiency the caller gives, P_s = P_h / η. Supply `flow_m3_h`, `pressure_rise_bar` (discharge minus suction) and `pump_efficiency`; there is no default efficiency. Only pressure work is counted: kinetic and potential energy changes are neglected, and motor and drive losses are excluded, so the electrical demand is not established. It is a port of digitalmodel `field_development.facility_sizing.water_injection_pump_power`, with the flow converted from m³/h to m³/s and the pressure rise from bar to Pa.

Prompt:

> A water-injection pump moves 72 cubic metres per hour with a pressure rise of 200 bar at a pump efficiency of 0.8. What shaft power does it need?

Arguments:

```json
{
  "flow_m3_h": 72,
  "pressure_rise_bar": 200,
  "pump_efficiency": 0.8
}
```

Result:

```json
{
  "flow_m3_h": 72,
  "pressure_rise_bar": 200,
  "pump_efficiency": 0.8,
  "hydraulic_power_kw": 400.0,
  "shaft_power_kw": 500.0
}
```

Warning: motor and drive losses not included: electrical demand is not established by this tool

72 m³/h is 0.02 m³/s and 200 bar is 20 MPa, so the hydraulic power is 20e6 × 0.02 / 1000 = 400 kW and the shaft power at 80 % is 500 kW. The power is a duty-point screen; the pump curve and the motor are the caller's.
