# `subsea_layout_length`

`subsea_layout_length` places manifolds and, optionally, the host to shorten the straight lines between them and the wells. It returns the positions, each well's assignment and the total length of jumpers and flowlines. It compares that total with a one-manifold layout. A negative reduction means the extra manifolds make the layout longer.

The tool ports `optimize_layout`, `naive_layout` and `improvement_vs_naive` from `worldenergydata.field_development.layout_optimization`. The first seed is the well nearest the centroid, with the lowest well ID winning a tie. Each later seed is the well farthest from its nearest seed, with the highest ID winning a tie. An equally distant well joins the first tied manifold in seed order. The search uses the same compensated distances as Python, without a tolerance for ties.

The search updates positions using geometric medians. It stops when assignments repeat and each manifold moves less than 1e-9 km, or after 50 rounds. This local search can miss the shortest layout. Totals are rounded to 1e-6 km before calculating the reduction. If the one-manifold total is zero, the reported reduction is zero.

We assume Class 5 for concept screening. The tool estimates only the length of straight lines on a flat seabed. It excludes routes around obstacles, slope, water depth, riser and tie-in lengths and cost. The inputs below are invented.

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

Supply 1 to 200 wells with distinct, nonblank IDs of 1 to 40 characters. Each well and any fixed host need finite `x_km` and `y_km` coordinates within ±1,000,000 km in one planar frame. Omit the host to let the search place it.

The manifold count must be an integer from 1 to 50 and defaults to 1. The tool caps the count at the number of wells and warns when it applies the cap. Coincident wells can share a manifold and leave another unused. The tool then warns that fewer manifolds would serve the same wells. The total still includes the unused manifold’s flowline to the host.

For example, request four manifolds for wells A (0, 0), B (0, 0) and C (5, 0) km with the host fixed at (6, 0) km. The cap allows three manifolds. A and B share `mf-1` at (0, 0), C uses `mf-2` at (5, 0) and `mf-3` at (5, 0) has no well. The total is 6 + 1 + 1 = 8 km, against 11 km for one manifold, a reduction of 3/11 = 0.272727.

## Continual improvement

Recheck the tied distances and coincident wells against the reference engine whenever its search or rounding changes.
