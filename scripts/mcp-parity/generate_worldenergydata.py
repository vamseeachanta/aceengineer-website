"""Generate MCP parity expected values from the worldenergydata Python engine.

Same method and file format as generate.py, for tools ported from worldenergydata.
Reads cases-worldenergydata.json and writes
tests/parity/mcp-parity-worldenergydata.json. The adapter only renames fields.

Usage, from the repository root, with a clean worldenergydata checkout of main:

    uv sync --frozen --project ../worldenergydata --python 3.12
    uv run --frozen --project ../worldenergydata --python 3.12 \
        python scripts/mcp-parity/generate_worldenergydata.py --worldenergydata ../worldenergydata
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from pathlib import Path

from generate import ROOT, git, leaves, pattern

CASES = ROOT / "scripts" / "mcp-parity" / "cases-worldenergydata.json"
OUT = ROOT / "tests" / "parity" / "mcp-parity-worldenergydata.json"


def cost_escalation_factor(a):
    from worldenergydata.cost.escalation_mcp import mcp_tool

    r = mcp_tool(dict(a))
    return {
        "factor": r["factor"],
        "amount_usd": r["amount_usd"],
        "reference_year": r["reference_year"],
        "index_path": r["index_path"],
        "index_points": [{k: p[k] for k in ("component", "year", "value")} for p in r["index_points"]],
        "provisional_years": r["provisional_years"],
        "source": {"licence": r["source"]["licence"], "csv_sha256": r["source"]["public_rows_sha256"]},
    }


ADAPTERS = {"cost_escalation_factor": cost_escalation_factor}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--worldenergydata", required=True, type=Path, help="worldenergydata checkout")
    repo = ap.parse_args(argv).worldenergydata.resolve()
    if git(repo, "status", "--porcelain", "--untracked-files=no"):
        sys.exit("worldenergydata checkout has local changes; use a clean checkout of main")

    from worldenergydata.cost import escalation_mcp

    if repo not in Path(escalation_mcp.__file__).resolve().parents:
        sys.exit(f"imported worldenergydata from {escalation_mcp.__file__}, not from {repo}")

    spec = json.loads(CASES.read_text(encoding="utf-8"))
    tools = {}
    for tool, entry in spec["tools"].items():
        cases = []
        for case in entry["cases"]:
            got = dict(leaves(ADAPTERS[tool](case["arguments"])))
            unknown = sorted({pattern(p) for p in got} - set(entry["outputs"]))
            if unknown:
                sys.exit(f"{tool}: adapter returned outputs without a tolerance: {unknown}")
            cases.append({**case, "expected": got})
        tools[tool] = {**entry, "cases": cases}

    commit = git(repo, "rev-parse", "HEAD")
    doc = {
        "about": spec["about"],
        "worldenergydata": {
            "repository": "https://github.com/vamseeachanta/worldenergydata",
            "commit": commit,
            "commit_is_origin_main": commit == git(repo, "rev-parse", "origin/main"),
            "generated": dt.date.today().isoformat(),
            "python": sys.version.split()[0],
        },
        "generator": "scripts/mcp-parity/generate_worldenergydata.py",
        "not_compared": spec["not_compared"],
        "known_drift": spec["known_drift"],
        "tools": tools,
    }
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {sum(len(t['cases']) for t in tools.values())} cases, {commit[:12]}")


if __name__ == "__main__":
    main()
