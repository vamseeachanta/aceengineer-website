# `water_injection_power`

`water_injection_power` estimates hydraulic and shaft power at a positive-flow duty point. At 72 m³/h, 200 bar and 80 % pump efficiency, the pump delivers 400 kW of hydraulic power and requires 500 kW at the shaft.

**Zero flow is refused.** Hydraulic power is zero at [shutoff](https://datatool.pumps.org/pump-fundamentals/pump-curves.html), but a running pump can still [transfer shaft power into heat](https://www.ksb.com/en-global/centrifugal-pump-lexicon/article/operating-behaviour-1118222). Use the manufacturer's power curve for that condition. The report also refuses saved zero-flow results.

Supply all three inputs as finite numbers. The upper limits are inclusive.

| Input | Accepted range |
|---|---|
| `flow_m3_h` | Greater than 0 and at most 50,000 m³/h |
| `pressure_rise_bar` | Discharge minus suction pressure greater than 0 and at most 2,000 bar |
| `pump_efficiency` | Duty-point efficiency greater than 0 and at most 1, with no default |

This screening calculation uses pressure work for steady, incompressible flow. It neglects kinetic and potential energy changes and excludes motor and drive losses. The tool rejects results that overflow or round to zero during calculation.

The [DOE pump sourcebook, Section 1, page 9](https://www.energy.gov/sites/prod/files/2014/05/f16/pump.pdf#page=13) gives the fluid power and pump efficiency relationships. The tool ports digitalmodel `field_development.facility_sizing.water_injection_pump_power`. With the units above, hydraulic power in kW is flow × pressure rise ÷ 36. Divide by pump efficiency for shaft power.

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

72 m³/h is 0.02 m³/s and 200 bar is 20 MPa. Hydraulic power is 20,000,000 × 0.02 ÷ 1,000 = 400 kW. Shaft power is 400 ÷ 0.8 = 500 kW.

## Continual improvement

Compare the screen with published pump curves across the manufacturer's operating range.
