# `fire_pump_redundancy`

Check whether enough independent fire pump systems can each deliver a specified share of the design demand at the required discharge head.

## Inputs

Run [`fire_water_demand`](fire_water_demand.md) with a ring main and required remote pressure. Copy the unrounded `demand_m3_h` and `pump_discharge_pressure_kpa` results. Use the same `density_kg_m3` as in its `ring_main` input. The remote pressure alone omits the ring losses and elevation change.

- Supply 1 to 16 uniquely named systems in `pump_systems`. Give each system’s positive `flow_m3_h` (up to 100,000 m³/h) at its positive `head_m` (up to 10,000 m). Cite the pump curve or test record in `basis`.
- Declare the same 1 to 10 `common_mode` categories for every system. A category such as `power`, `driver` or `fire_area` names a source of dependence. Each source identifier must contain 1 to 100 Unicode code points. Blank names and sources are refused. Category names keep their case after trimming. Source identifiers ignore whitespace and use full Unicode case folding.
- Supply an integer `required_independent_systems` from 1 to 16 and a positive `capacity_fraction` up to 10. Cite the project criteria in `redundancy_basis`. Each citation takes a `standard`, `edition`, `clause` and optional `note`. Treat all supplied clauses as assumed until verified.

## Method and limits

The tool follows digitalmodel’s [pump redundancy check](https://github.com/vamseeachanta/digitalmodel/blob/8b41d1e00fb64e4f6e167451fb6358254d5b71f4/src/digitalmodel/foam_system/pump_redundancy.py). Each system must deliver at least `capacity_fraction × demand_m3_h` and reach a head of `1000 × pump_discharge_pressure_kpa / (density_kg_m3 × 9.80665)` metres. The comparisons allow a relative difference of 1e-9 at the limit.

The result lists qualifying pairs that share sources and the largest set in which every pair differs in every declared category. If several sets tie, input order decides. The requirement is met when the set contains at least the required count. The shortfall is the number still needed.

If two qualifying pumps share a fire area recorded as `Außenbereich 1` and `AUẞENBEREICH 1`, only one counts. A requirement for two then falls short by one. The check covers only declared dependencies. Check physical separation, start reliability, fuel endurance and parallel operation within a system separately.

## Worked example

> The project requires 2 independent systems, each at full demand (capacity fraction 1). Check 420 cubic metres per hour at 854.5043718740756 kPa with water density 1025 kilograms per cubic metre. Each system has a separate generator and driver and delivers 450 cubic metres per hour at 120 m.

### Arguments

```json
{
  "demand_m3_h": 420.0,
  "pump_discharge_pressure_kpa": 854.5043718740756,
  "density_kg_m3": 1025,
  "pump_systems": [
    {
      "name": "P1",
      "flow_m3_h": 450,
      "head_m": 120,
      "common_mode": {
        "power": "gen 1",
        "driver": "diesel A"
      },
      "basis": {
        "standard": "vendor pump curve",
        "edition": "rev A",
        "clause": "test record"
      }
    },
    {
      "name": "P2",
      "flow_m3_h": 450,
      "head_m": 120,
      "common_mode": {
        "power": "gen 2",
        "driver": "diesel B"
      },
      "basis": {
        "standard": "vendor pump curve",
        "edition": "rev A",
        "clause": "test record"
      }
    }
  ],
  "required_independent_systems": 2,
  "capacity_fraction": 1,
  "redundancy_basis": {
    "standard": "project basis",
    "edition": "rev 1",
    "clause": "fire pumps"
  }
}
```

### Result

```json
{
  "pump_redundancy": {
    "required_flow_m3_h": 420,
    "required_head_m": 85.0099475180991,
    "independent_set": [
      "P1",
      "P2"
    ],
    "meets_requirement": true,
    "shortfall": 0,
    "common_mode_pairs": [],
    "criteria": "project basis (rev 1) fire pumps"
  }
}
```

Both systems reach the required 85.01 m head and each exceeds 420 m³/h. The cited records and project criteria in this example are illustrative.

## Continual improvement

Add a published pump-curve example with independently verified project criteria.
