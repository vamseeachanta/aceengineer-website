# `critical_power_capacity_screen`

`critical_power_capacity_screen` checks whether every planned kilowatt of a data-center critical power topology is usable. For N or N+k modules on one shared output bus, two independent 2N paths, or block-redundant blocks with one reserve block (given last), it gives the usable rating of each path (rating times the product of the derating factors), the usable capacity, the load on each unit and the highest utilisation, the shortfall in the evaluated state before any failure (the maintenance unit out, in maintenance mode), the worst single failure and the load it leaves uncarried, whether one unit can be taken out without loss of load (concurrent maintainability, capacity view) and whether that holds with no shared output bus (fault tolerance, capacity view), and a list of single points of failure. N+k usable capacity is the sum of the modules; 2N usable capacity is the smaller path, as either path shall carry the whole load; block-redundant usable capacity is the number of active blocks times the smallest load per share a loaded block can take, because the load is shared equally (blocks of 400, 800 and 600 kW carry 2 x 400 = 800 kW, not 1200 kW); installed capacity is the sum of the in-service usable ratings. In maintenance mode the unit whose removal leaves the worst further failure is taken out first and the result describes that state. Uptime Institute Tier concepts (concurrent maintainability, fault tolerance) are cited by concept only; a derating factor of 0.8 is how the 125 % continuous-load rule of NEC (NFPA 70, 2020) 215.2(A)(1) and 215.3 would be applied, and the tool does not apply it by itself. It is a port of digitalmodel `power.datacenter.critical_power_capacity.critical_power_capacity_screen`, part of digitalmodel issue 8057. Not established: switchgear, transfer switches, cables, controls, transfer time and ride-through are not checked; the parallel output bus and the block transfer switches are listed as single points of failure from the topology, not modelled; no failure-rate data are held. The inputs below are a synthetic hall chosen for hand arithmetic: 4 x 500 kW x 0.95 = 1900 kW usable.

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
  "installed_usable_kw": 1900,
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
  "single_points_of_failure": [
    "parallel bus: the common output bus of the paralleled modules is shared by all of them (assumed from the topology; not modelled)"
  ]
}
```

Warning: capacity view only: switchgear, transfer switches, cables, controls, transfer time and ride-through are not checked

The four modules give 1900 kW usable against a 1350 kW load, a utilisation of 0.711. With the worst module lost, 1425 kW remains, so the hall carries its load and one module can be taken out for maintenance. It is not fault tolerant in the capacity view because all four modules share one output bus, which the tool lists as a single point of failure. At 1500 kW the same modules would be 75 kW short after one failure.
