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

> Sensitivity: NPV change (annual example, -10%/+10% input) — cash_flows[0] +50.00%/-50.00%.

The [sweep tables](https://github.com/vamseeachanta/digitalmodel/tree/82404f9165e3d175006a1b5ce7499082b994ddea/docs/domains/sensitivity)
cover 12 calculations. Each pair gives the relative change in the primary
result when one input is multiplied first by 0.90 and then by 1.10, with all
other inputs fixed. For a negative flow the second change makes it more
negative. For a result expressed as a percentage the change is relative to
its baseline, in percent.

The input with the largest absolute change over all ten steps leads. Tied
inputs each get a pair. Array indices start at zero. Code parameters use
their field names. All numbers and indices refer to the named **synthetic
example**. The server does not vary the caller's inputs.

The server selects the matching anode type, soil drainage condition or
decline model where the tables offer alternatives. Fatigue uses the library
example unless the call includes curve values, when it uses the synthetic
curve example. Other calculations have a single reference case. Sensitivity
at the caller's particular operating point is **not established**.

## Rebuild and verify

Use Node and Python 3.12 with the website's existing dependencies and a digitalmodel
repository containing the commit from [#5517](https://github.com/vamseeachanta/digitalmodel/pull/5517).
It includes the map from [#5513](https://github.com/vamseeachanta/digitalmodel/pull/5513).
From the website root run

```sh
uv run --python 3.12 python scripts/mcp/build_sensitivity.py --digitalmodel ../digitalmodel --check
```

The script reads the pinned map and CSV files with `git show`. It verifies
the source phrase behind each class label and ranks the inputs in each case.
With `--check`, it uses Node to call
every tool locally and checks both forms of each reply, including the metric,
all tied inputs and the signed changes rounded to two decimal places.

To check an export of the same revision, use `--check --domains DIR` where
`DIR` contains `sensitivity-map.yaml` and the `sensitivity/` CSV directory.
This mode reads the files directly and cannot regenerate the snapshot.

When updating the revision, review the short class descriptions against
the map's drivers and reasons. Omit `--check` to rebuild
[sensitivity.json](../../mcp-server/data/sensitivity.json), then run the check
again. The Jest tests compare the displayed changes with raw reference
results or hand calculations.
