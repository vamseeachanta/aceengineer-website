# `safety_incidence_rate`

`safety_incidence_rate` returns the number of cases per 200,000 employee-hours, the US Bureau of Labor Statistics (BLS) incidence-rate method behind TRIR and LTIR, with the formula written out in the user's numbers. Supply `incident_count`, the whole number of cases the user chose to count (for example OSHA recordables), and `hours_worked`, the employee-hours actually worked by the same people in the same period. Optional `peer_rates`, at least 10 rates of a peer group, add the first quartile, median and third quartile (inclusive linear interpolation) and where the rate falls among them. Zero or missing hours are refused, never read as a zero rate; a fractional count and fewer than 10 peer rates are refused. The formula shows the rate to 5 significant digits, or more when 5 would put the shown value on the other side of a peer quartile than the rate itself; `rate_per_200000_hours` is never rounded. The tool gives no acceptance threshold or compliance verdict; to combine groups, add their cases and hours first. It is a port of worldenergydata `hse.incidence_rate.incidence_rate` and `hse.peer_quartiles.peer_quartiles`. The inputs below are invented.

Prompt:

> A crew had 3 recordable cases in 412,000 hours worked. What is its incidence rate by the BLS method?

Arguments:

```json
{
  "incident_count": 3,
  "hours_worked": 412000
}
```

Result:

```json
{
  "rate_per_200000_hours": 1.4563106796116505,
  "formula": "3 x 200,000 / 412,000 = 1.4563",
  "base_hours": 200000,
  "incident_count": 3,
  "hours_worked": 412000,
  "peer_quartiles": null,
  "peer_position": null
}
```

Check by hand: 3 x 200,000 / 412,000 = 1.4563 cases per 200,000 h. Published check: the BLS ABC Company example, (7 x 200,000) / 400,000 = 3.5 and (3 x 200,000) / 400,000 = 1.5; the tool gives 3.5 and 1.5. Source: BLS, "How To Compute Your Firm's Incidence Rate for Safety Management", last modified March 10, 2025, https://www.bls.gov/iif/overview/compute-nonfatal-incidence-rates.htm.
