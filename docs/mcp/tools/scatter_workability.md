# `scatter_workability`

`scatter_workability` returns `operability_pct`, the percentage of occurrences with significant wave height at or below the limit for the peak period. Supply `counts` with `Hs` rows (m) and `Tp` columns (s), using increasing bin centres. For `limits`, supply one height in m, one per column or a curve such as `{"Tp":[6,10],"Hs":[1,2]}`. The tool interpolates linearly between points and uses the nearest end limit beyond the curve. Zero total occurrence gives 0% with a warning. Use `weather_window` to assess continuous durations from a time series.

Prompt:

> What percentage of sea states are operable? For Tp columns of 6, 8 and 10 s, the counts are 12, 3 and 5 at Hs = 1 m and 1, 7 and 2 at Hs = 2 m. Use Hs limits of 1, 2 and 1.5 m in that order.

Arguments:

```json
{
  "Hs": [1, 2],
  "Tp": [6, 8, 10],
  "counts": [[12, 3, 5], [1, 7, 2]],
  "limits": [1, 2, 1.5]
}
```

Result:

```json
{
  "operability_pct": 90.0
}
```
