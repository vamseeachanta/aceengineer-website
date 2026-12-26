# MCP parity suite

The public MCP server (`mcp-server/`, Node) ports calculators whose reference
implementation is the Python package
[digitalmodel](https://github.com/vamseeachanta/digitalmodel). The parity suite runs a
fixed set of cases per tool through the Node server (`tools/call` on the same handler the
Vercel function uses) and compares each output with the value digitalmodel returns for the
same arguments. It runs in pull-request CI as the job "MCP parity with digitalmodel"
(under one second of test time, three-minute job limit) and fails on drift.

| File | Content |
|---|---|
| `scripts/mcp-parity/cases/<tool>.json` | One tool: case inputs, per-output tolerances with their basis, optional `not_compared` and `known_drift` |
| `scripts/mcp-parity/cases/_fixture.json` | Shared header: `about`, `not_compared`, `known_drift` |
| `scripts/mcp-parity/adapters/<tool>.py` | One tool: the function, named after the tool, that calls digitalmodel |
| `scripts/mcp-parity/generate.py` | Runs each case through digitalmodel and writes the fixture (`--tool <tool>` for one tool) |
| `tests/parity/mcp-parity/<tool>.json` | Generated: cases, expected values, digitalmodel commit |
| `tests/parity/fixture.js` | Assembles a per-tool directory into one fixture |
| `tests/parity/compare.js` | Runs the cases through the Node server and compares |
| `scripts/mcp-parity/tolerances.js` | Closure tolerances shared by the live check, Jest, parity suite and sweep |
| `tests/parity/mcp-parity.test.js` | The check (`npm run test:mcp-parity`) |
| `scripts/mcp-parity/sweep.py`, `sweep.js` | Compares random inputs over each tool's whole range (see Sweep) |
| `scripts/mcp-parity/report.js` | Per-tool table of values compared and largest difference |

Tools ported from [worldenergydata](https://github.com/vamseeachanta/worldenergydata) use
`cases-worldenergydata.json`, `generate_worldenergydata.py` and
`tests/parity/mcp-parity-worldenergydata.json` with the same rules and the same comparison.
The command to regenerate them is in the script.
Tools ported from [assethold](https://github.com/vamseeachanta/assethold) (`portedPackage: 'assethold'`)
use `cases-assethold.json`, `generate_assethold.py` and `tests/parity/mcp-parity-assethold.json` in the same way.

## Rules

- Inputs are public reference cases (from `tests/js/fixtures/mcp-golden/<tool>.json`) or made up.
- Expected values come only from digitalmodel main, never from the Node implementation.
  Each adapter in `adapters/<tool>.py` passes the arguments to the function named in the tool's
  `portedFrom`, then renames fields and converts units. It does no other arithmetic.
  Outputs that digitalmodel does not return are listed under `not_compared`.
- A numeric output passes when `|node - python| <= max(abs, rel * max(|node|, |python|))`.
  Strings, booleans, nulls and counts must be equal. Every output's tolerance states its basis:
  closed-form arithmetic (rel 1e-9) or the rounding each engine applies.
- Closure errors use absolute differences. For `lateral_pile_response`, let H and M be
  the magnitudes of head shear and moment, and L the embedded length. The limits are
  `1e-9 * max(H, M/L)` for `residual_kn` and `force_balance_kn`, and
  `1e-9 * max(M, H*L)` for `moment_balance_kn_m`. For `stress_joint_profile`,
  `residual_deg` uses `1e-9 * abs(theta_deg)`. The Python adapter omits this rotation
  error, so parity checks it against the analytical closure target of zero.
  The sweep passes the limits for each sampled case from Node to Python.
- `known_drift` lists outputs that differ today, each with an open issue. Any other
  difference fails the check. A listed output that stops differing also fails, until the
  entry is removed from `cases/<tool>.json` and the fixture is regenerated.
- One file per tool keeps tool pull requests from editing a shared file.

## Regenerate

From the repository root, with a clean checkout of digitalmodel `main` next to this repository:

```bash
git -C ../digitalmodel fetch origin main && git -C ../digitalmodel checkout --detach origin/main
uv sync --frozen --project ../digitalmodel --python 3.12
uv run --frozen --project ../digitalmodel --python 3.12 \
    python scripts/mcp-parity/generate.py --digitalmodel ../digitalmodel   # add --tool <tool> for one tool
npm run test:mcp-parity
node scripts/mcp-parity/report.js --all
```

`--frozen` keeps uv from rewriting digitalmodel's `uv.lock`. The generator refuses a dirty
checkout and records the commit and whether it equals `origin/main`. The test requires
`commit_is_origin_main` to be true.

## Sweep

The committed cases check chosen points. The sweep samples each tool's whole input range and
compares every answer with digitalmodel, at the tolerances above. Run it when a digitalmodel
change touches a function in `portedFrom`, against the branch with the change, and before a
new tool goes live:

```bash
uv run --frozen --project ../digitalmodel --python 3.12 \
    python scripts/mcp-parity/sweep.py --calls 300
```

It exits 1 when a value differs, when a tool answers an input that digitalmodel refuses, when
a tool's calculation fails instead of refusing the input, or when no call to a tool was
answered by both sides. `--seed` changes the sample and `--tool`
limits it to one tool. It covers the tools in `tests/parity/mcp-parity/`, not those ported from
worldenergydata. It needs a digitalmodel checkout, so it does not run in pull-request CI.
`tests/python/test_mcp_parity_sweep.py` tests the comparison itself.

A match shows that the tool and the engine agree. It does not show that the engine meets the
standard.
