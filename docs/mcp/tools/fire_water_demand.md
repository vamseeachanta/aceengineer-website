# `fire_water_demand`

The tool adds each deluge zone’s area times its application rate to the simultaneous hydrant flow. Supply a `rate_basis` and, for positive flow per hydrant, a `hydrant_basis`. Each citation gives the standard or design basis, edition and clause. The user supplies the rates.

A `ring_main` can have two open paths to one offtake or a single loop of segments with several offtakes and sectioning valves. The two paths balance Darcy-Weisbach losses. For a loop the governing offtake has the largest sum of friction loss and rise. With `remote_pressure_required_kpa`, the tool adds ρ g times that sum to the remote pressure to obtain pump discharge pressure, then converts it to head. The tool supports caller-supplied fitting loss coefficients and velocity limits. Cross-connections, additional supplies and lookup tables for fittings or service limits are outside this screen.

To check pump redundancy, pass `demand_m3_h`, `pump_discharge_pressure_kpa` and the same `ring_main.density_kg_m3` to [`fire_pump_redundancy`](fire_pump_redundancy.md).

## Worked demand and pressure example

Prompt:

> A process deck of 400 square metres at 10 litres per minute per square metre and a wellhead area of 150 square metres at 20 discharge at once into a 0.3 m ring main with paths of 120 m and 360 m, 15 m up to the remote node, which needs 700 kPa. What are the demand and the pump pressure?

Arguments:

```json
{
  "deluge_zones": [
    {
      "name": "process deck",
      "area_m2": 400,
      "application_rate_lpm_m2": 10
    },
    {
      "name": "wellhead",
      "area_m2": 150,
      "application_rate_lpm_m2": 20
    }
  ],
  "rate_basis": {
    "standard": "user basis",
    "edition": "project",
    "clause": "rate table"
  },
  "ring_main": {
    "inner_diameter_m": 0.3,
    "roughness_m": 4.5e-05,
    "density_kg_m3": 1025,
    "kinematic_viscosity_m2_s": 1.19e-06,
    "path_a_length_m": 120,
    "path_b_length_m": 360,
    "elevation_change_m": 15
  },
  "remote_pressure_required_kpa": 700
}
```

Result:

```json
{
  "zones": [
    {
      "name": "process deck",
      "area_m2": 400,
      "application_rate_lpm_m2": 10,
      "flow_m3_h": 240
    },
    {
      "name": "wellhead",
      "area_m2": 150,
      "application_rate_lpm_m2": 20,
      "flow_m3_h": 180
    }
  ],
  "deluge_flow_m3_h": 420,
  "hydrant_flow_m3_h": 0,
  "demand_m3_h": 420,
  "ring_main": {
    "status": "computed",
    "path_a_flow_m3_h": 270.4911853578096,
    "path_b_flow_m3_h": 149.50881464219037,
    "path_a_velocity_m_s": 1.0629631904316421,
    "path_b_velocity_m_s": 0.5875325157065318,
    "path_a_velocity_check": {
      "status": "not established",
      "gap": "velocity limit by service not supplied"
    },
    "path_b_velocity_check": {
      "status": "not established",
      "gap": "velocity limit by service not supplied"
    },
    "minor_loss_k_a": 0,
    "minor_loss_k_b": 0,
    "head_loss_m": 0.37079150985033443,
    "elevation_change_m": 15,
    "basis": "one supply node and one remote offtake; both paths open"
  },
  "pump_discharge_pressure_kpa": 854.5043718740756,
  "pump_head_m": 85.0099475180991
}
```

Warning: velocity check not established: velocity limit by service not supplied; no public table held

The two zones flow 240 and 180 m3/h, so the demand is 420 m3/h. The shorter path carries the larger share of the flow, and the pump pressure is the 700 kPa at the remote node plus the ring head loss and the 15 m rise. The example rates are illustrative. For design work, cite the governing standard and clause.

## Continual improvement

Add clause-specific application rates when verified sources are available.
