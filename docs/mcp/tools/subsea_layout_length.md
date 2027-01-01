# `subsea_layout_length`

`subsea_layout_length` places manifolds, and the host when the user does not fix it, so that the total straight length of well-to-manifold jumpers and manifold-to-host flowlines is short. It returns the manifold positions, the manifold of each well, the host position, the total length and the length of the same search with one manifold for comparison. It is a port of `worldenergydata.field_development.layout_optimization` (`optimize_layout`, `naive_layout`, `improvement_vs_naive`): a deterministic k-medians search with farthest-point seeding and geometric-median updates, at most 50 rounds. The search is local, so the layout is good but not always the shortest. Lengths are straight lines between points on a flat seabed, rounded to 1e-6 km; routes, slope, obstacles, water depth, riser and tie-in lengths and cost are not included. The inputs below are invented.

Prompt:

> Six wells lie in two groups: (0, 0), (1, 0) and (0, 1) km, and (10, 0), (11, 0) and (10, 1) km. The host is fixed at (5, 5) km. Where do 2 manifolds go, and how long are the jumpers and flowlines in total against one manifold?

Arguments:

```json
{
  "wells": [
    {
      "id": "W1",
      "x_km": 0,
      "y_km": 0
    },
    {
      "id": "W2",
      "x_km": 1,
      "y_km": 0
    },
    {
      "id": "W3",
      "x_km": 0,
      "y_km": 1
    },
    {
      "id": "W4",
      "x_km": 10,
      "y_km": 0
    },
    {
      "id": "W5",
      "x_km": 11,
      "y_km": 0
    },
    {
      "id": "W6",
      "x_km": 10,
      "y_km": 1
    }
  ],
  "n_manifolds": 2,
  "host": {
    "x_km": 5,
    "y_km": 5
  }
}
```

Result:

```json
{
  "manifolds": [
    {
      "id": "mf-1",
      "x_km": 0.5,
      "y_km": 0.5
    },
    {
      "id": "mf-2",
      "x_km": 10,
      "y_km": 0.8333333333333333
    }
  ],
  "assignment": [
    {
      "well_id": "W1",
      "manifold_id": "mf-1"
    },
    {
      "well_id": "W2",
      "manifold_id": "mf-1"
    },
    {
      "well_id": "W3",
      "manifold_id": "mf-1"
    },
    {
      "well_id": "W4",
      "manifold_id": "mf-2"
    },
    {
      "well_id": "W5",
      "manifold_id": "mf-2"
    },
    {
      "well_id": "W6",
      "manifold_id": "mf-2"
    }
  ],
  "host": {
    "x_km": 5,
    "y_km": 5
  },
  "n_manifolds": 2,
  "total_length_km": 17.295531,
  "simple_layout_length_km": 34.385734,
  "reduction_vs_simple_fraction": 0.497014
}
```

Warning: Lengths are straight lines between points on a flat seabed. Route detours, seabed slope, obstacles, crossings, riser and tie-in lengths and spare slots are not included, so real flowline lengths are longer.

Hand check: at (0.5, 0.5) km the unit vectors to (0, 0), (1, 0), (0, 1) and the host (5, 5) are (±1, ±1)/√2 and sum to zero, so the west manifold is their geometric median, with 3 × √0.5 = 2.121320 km of jumpers and 4.5√2 = 6.363961 km of flowline. With one manifold and a free host, three wells on a right triangle with 1 km legs give the Fermat-point total sqrt(2 + √3) = 1.931852 km.

Limits: 1 to 200 wells with distinct names, 1 to 50 manifolds (more than the wells gives one per well, with a warning), coordinates within ±1,000,000 km on one planar frame.
