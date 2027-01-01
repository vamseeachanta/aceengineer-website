# `critical_power_capacity_screen`

`critical_power_capacity_screen` checks whether every planned kilowatt of a data-center critical power topology is usable. For N or N+k modules on one shared output bus, two independent 2N paths, or block-redundant blocks with one reserve block (given last), it gives the usable rating of each path (rating times the product of the derating factors), the usable capacity, the load on each unit and the highest utilisation, the shortfall with every unit running, the worst single failure and the load it leaves uncarried, whether one unit can be taken out without loss of load (concurrent maintainability, capacity view) and whether that holds with no shared output bus (fault tolerance, capacity view), a list of single points of failure, and whether the declared redundancy holds (`declared_redundancy_met`): in the design state with every unit in service, N carries the load, N+k carries it after its k largest modules are lost, and 2N or block redundant carry it after the worst single loss of a path or block; `declared_redundancy_shortfall_kw` is the load then not carried. write_report reads two pass/fail flags from this step, `declared_redundancy_met` and `concurrently_maintainable`, and fails the step when either is false, so a plain N design reads not met when one unit cannot be taken out without loss of load: N on 500 + 450 kW with a 900 kW load has `declared_redundancy_met` true (950 kW usable), but without the 500 kW unit only 450 kW remains, so `concurrently_maintainable` is false and the report reads not met. N+k usable capacity is the sum of the modules; 2N usable capacity is the smaller path, as either path shall carry the whole load. For block redundancy, multiply the number of active blocks by the smallest usable rating among the blocks carrying equal shares. If the reserve takes multiple shares, divide its rating by the number it takes before comparing ratings. An uncovered share reduces the capacity for equal sharing to zero. In maintenance mode the unit whose removal leaves the worst further failure is taken out first and the result describes that state. Uptime Institute Tier concepts (concurrent maintainability, fault tolerance) are cited by concept only; a derating factor of 0.8 is how the 125 % continuous-load rule of NEC (NFPA 70, 2020) 215.2(A)(1) and 215.3 would be applied, and the tool does not apply it by itself. It is a port of digitalmodel `power.datacenter.critical_power_capacity.critical_power_capacity_screen`, part of digitalmodel issue 8057. Not established: switchgear, transfer switches, cables, controls, transfer time and ride-through are not checked; the parallel output bus and the block transfer switches are listed as single points of failure from the topology, not modelled; no failure-rate data are held. The inputs below are a synthetic hall chosen for hand arithmetic: 4 x 500 kW x 0.95 = 1900 kW usable.

Prompt:

> A data hall has a critical IT load of 1350 kW on four 500 kW UPS modules in N+1 on one bus, derated by 0.95 for ambient. What is the usable capacity, and does the hall still carry its load if the worst module fails?

Arguments:

```json
{
  "design_it_load_kw": 1350,
  "topology": "N+1",
  "path_ratings_kw": [
    500,
    500,
    500,
    500
  ],
  "derating_factors": [
    {
      "name": "ambient",
      "factor": 0.95
    }
  ]
}
```

Result:

```json
{
  "design_it_load_kw": 1350,
  "topology": "N+1",
  "derating_product": 0.95,
  "usable_kw_per_path": [
    475,
    475,
    475,
    475
  ],
  "usable_kw": 1900,
  "path_load_kw": [
    337.5,
    337.5,
    337.5,
    337.5
  ],
  "utilisation": 0.7105263157894737,
  "normal_shortfall_kw": 0,
  "maintenance_unit": null,
  "worst_single_failure": {
    "unit": "module 1",
    "remaining_kw": 1425,
    "shortfall_kw": 0
  },
  "concurrently_maintainable": true,
  "fault_tolerant": false,
  "declared_redundancy_shortfall_kw": 0,
  "declared_redundancy_met": true,
  "single_points_of_failure": [
    "parallel bus: the common output bus of the paralleled modules is shared by all of them (assumed from the topology; not modelled)"
  ]
}
```

Warning: capacity view only: switchgear, transfer switches, cables, controls, transfer time and ride-through are not checked

The four modules give 1900 kW usable against a 1350 kW load, a utilisation of 0.711. With the worst module lost, 1425 kW remains, so the hall carries its load and one module can be taken out for maintenance. It is not fault tolerant in the capacity view because all four modules share one output bus, which the tool lists as a single point of failure. The declared N+1 therefore holds. At 1500 kW the same modules would be 75 kW short after one failure (1500 − 3 × 475 = 75 kW), and `declared_redundancy_met` would be false.
