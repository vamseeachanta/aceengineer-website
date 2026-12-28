"""Compare the Node MCP tools with digitalmodel over their whole input ranges.

sweep.js samples arguments for each tool and runs them through the Node server. This
script runs the same arguments through the digitalmodel adapters in
scripts/mcp-parity/adapters/<tool>.py and applies the tolerances in
tests/parity/mcp-parity/<tool>.json and the case-specific residual tolerances from sweep.js.

It exits 1 when a value differs, when a tool answers an input that digitalmodel
refuses, when a tool's calculation fails instead of refusing the input, or when a
tool has no call that both sides answered. An input that the Node
tool refuses is counted and not compared, because the tools add input checks.

Usage, from the aceengineer-website root:

    uv run --frozen --project ../digitalmodel --python 3.12 \
        python scripts/mcp-parity/sweep.py [--calls 300] [--seed 1] [--tool NAME]
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import warnings
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import generate  # noqa: E402

FIXTURE = generate.OUT_DIR


def load_tools(directory=FIXTURE):
    """Per-tool expected values, as tests/parity/fixture.js loadToolDir assembles them."""
    tools = {}
    for path in sorted(directory.glob("*.json")):
        if path.name == generate.HEADER:
            continue
        entry = json.loads(path.read_text())
        tool = entry.pop("tool")
        if f"{tool}.json" != path.name:
            raise ValueError(f"{path} names tool {tool}")
        if "cases" in entry:
            tools[tool] = entry
    return tools


class Adapters(dict):
    """Loads scripts/mcp-parity/adapters/<tool>.py on first use."""

    def __missing__(self, tool):
        self[tool] = generate.load_adapter(tool)
        return self[tool]


COLUMNS = ("same", "node refuses", "node fails", "engine refuses", "differs")
FAILURES = ("node fails", "engine refuses", "differs")


def is_number(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def within(node, python, tol):
    """Same rule as difference() in tests/parity/compare.js."""
    if is_number(node) and is_number(python):
        scale = max(abs(node), abs(python))
        return abs(node - python) <= max(tol["abs"], tol["rel"] * scale)
    return type(node) is type(python) and node == python


def classify(row, adapter, outputs):
    """Return (outcome, detail) for one sampled call."""
    if row["refusal"]:
        return "node refuses", ""
    if row["failure"]:
        return "node fails", row["failure"]
    try:
        expected = dict(generate.leaves(adapter(row["arguments"])))
    except (ValueError, ArithmeticError) as error:
        # Any other exception is a fault in the adapter or the engine, not a refusal.
        return "engine refuses", str(error)
    # A passing verdict that the Node tool withheld because a unit is in doubt.
    node = dict(generate.leaves(row["result"])) | row.get("withheld", {})
    residuals = row.get("residuals", {})
    for path, tol in residuals.items():
        if "target" in tol:
            expected.setdefault(path, tol["target"])
    for path, python in expected.items():
        if path not in node:
            return "differs", f"{path}: missing from the Node result"
        tol = residuals.get(path) or outputs[generate.pattern(path)]
        if not within(node[path], python, tol):
            return "differs", f"{path}: node {node[path]}, reference {python}"
    return "same", ""


def compare(rows, adapters, tools):
    """Classify every row. Returns counts per tool and the first failures of each."""
    counts, failures = {}, []
    for row in rows:
        tool = row["tool"]
        outcome, detail = classify(row, adapters[tool], tools[tool]["outputs"])
        count = counts.setdefault(tool, Counter())
        count[outcome] += 1
        if outcome in FAILURES and count[outcome] <= 3:
            failures.append(f"{tool} {outcome}: {detail} | {json.dumps(row['arguments'])}")
    failures += [f"{t}: no call was answered by both sides" for t, c in counts.items() if not c["same"] + c["differs"]]
    return counts, failures


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--calls", type=int, default=300, help="calls per tool")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--tool", help="one tool only")
    args = ap.parse_args(argv)

    command = ["node", str(Path(__file__).with_name("sweep.js")), "--calls", str(args.calls), "--seed", str(args.seed)]
    if args.tool:
        command += ["--tool", args.tool]
    sampled = subprocess.run(command, check=True, capture_output=True, text=True).stdout
    rows = [json.loads(line) for line in sampled.splitlines() if line]
    if not rows:
        sys.exit("no calls sampled; check the tool name")

    warnings.simplefilter("ignore")  # engine range warnings, repeated for every sampled call
    tools = load_tools()
    counts, failures = compare(rows, Adapters(), tools)

    print("| Tool | " + " | ".join(COLUMNS) + " |")
    print("|---" * (len(COLUMNS) + 1) + "|")
    for tool, count in counts.items():
        print(f"| {tool} | " + " | ".join(str(count[c]) for c in COLUMNS) + " |")
    for failure in failures:
        print(failure)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
