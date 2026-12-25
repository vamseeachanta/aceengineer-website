# Reading the sensitivity line

Every successful MCP call returns one `sensitivity` string alongside `result`.
The text and structured replies carry the same line. The review digest covers it.
A refusal has no result or sensitivity line.

## Class guidance

> Sensitivity: based on past experience for pipe burst, wall thickness relative to outside diameter (comparable cases not established).

The [sensitivity map](https://github.com/vamseeachanta/digitalmodel/blob/1ce68b0b677887d776df7783ffad7baff9ece656/docs/domains/sensitivity-map.md)
assigns 27 calculations to this class of guidance. The line names a driver from
the map, keeping coupled inputs together where needed. Comparable past cases
and a numerical ranking are **not established**. Check the geometry, service,
method and loading before applying the trend.

The map excludes the two BSEE record lookups and the code input checklist.
They return `Sensitivity: not established.` The same applies to an unmapped tool.

## Sweep examples

> Sensitivity: NPV change (annual synthetic example, not your inputs; -10%/+10% input) — cash_flows[0] +50.00%/-50.00%.

The [sweep tables](https://github.com/vamseeachanta/digitalmodel/tree/82404f9165e3d175006a1b5ce7499082b994ddea/docs/domains/sensitivity)
cover 12 calculations. Each pair gives the relative change in the primary
result when one input is multiplied first by 0.90 and then by 1.10, with all
other inputs fixed. For a negative flow the second change makes it more
negative. For a result expressed as a percentage the change is relative to
its baseline, in percent.

The input with the largest absolute change over all ten steps leads. Tied
inputs each get a pair. Array indices start at zero. Code parameters use
their field names. All numbers and indices refer to the named **synthetic
example**, and the line says so. The server does not vary the caller's inputs.

An input is left out before ranking when this server refuses any of its ten
swept values, so a line never quotes a change the server cannot produce. At
the pinned revision this leaves out `time_step_hours` in the weather window
(the server takes multiples of 0.5 h; the sweep uses 2.7 to 3.3 h), the four
S-N curve constants `m1`, `log10_a1`, `m2` and `log10_a2` and also
`slope_change_cycles` in the synthetic fatigue curve (the two slopes then no
longer meet within 0.02), and `anode_utilisation_factor` in both anode
examples (1.10 x 0.82 = 0.902 exceeds the maximum of 0.9; for the flush
anode 1.04 x 0.82 = 0.8528 also exceeds its shape limit of 0.85). The fatigue
synthetic curve is then led by `stress_histogram[1].stress_range_mpa`. The
weather line keeps `hs_limit_m` and `required_duration_hours`, which tied
with `time_step_hours`. The anode leaders are unchanged.

The server selects the matching anode type, soil drainage condition or
decline model where the tables offer alternatives. Fatigue uses the library
example unless the call includes curve values, when it uses the synthetic
curve example. Other calculations have a single reference case. Sensitivity
at the caller's particular operating point is **not established**.

## Rebuild and verify

Use Python 3.12 with the website's existing dependencies and a digitalmodel
repository containing the commit from [#5517](https://github.com/vamseeachanta/digitalmodel/pull/5517).
It includes the map from [#5513](https://github.com/vamseeachanta/digitalmodel/pull/5513).
#5517 was squash-merged, so its head commit is not on digitalmodel main; in
a fresh clone run `git fetch origin pull/5517/head` first. Node 20 or later
must be on the path, because the script runs each swept value through this
server's `calculate()` (`scripts/mcp/sweep_acceptance.js`).
From the website root run

```sh
uv run --python 3.12 python scripts/mcp/build_sensitivity.py --digitalmodel ../digitalmodel
uv run --python 3.12 python scripts/mcp/build_sensitivity.py --digitalmodel ../digitalmodel --check
```

The script reads the pinned map, inputs and CSV files with `git show`. It
checks the class list, leaves out refused inputs, ranks each case
independently and writes the two result changes in input order to [sensitivity.json](../../mcp-server/data/sensitivity.json).
When updating the revision, review the short class descriptions against
the map's drivers and reasons. The tests check the displayed changes against
raw reference results or hand calculations.
