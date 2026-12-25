"""Generate MCP parity expected values from the assethold Python engine.

Same method and file format as generate.py, for tools ported from assethold.
Reads cases-assethold.json and writes tests/parity/mcp-parity-assethold.json.
The adapter only renames fields and passes the arguments to the engine.

Usage, from the repository root, with a clean assethold checkout of main next to this repository
(the engine needs only PyYAML besides the standard library):

    git -C ../assethold fetch origin main && git -C ../assethold checkout --detach origin/main
    PYTHONPATH=../assethold/src python3.12 scripts/mcp-parity/generate_assethold.py --assethold ../assethold
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from pathlib import Path

from generate import ROOT, git, leaves, pattern

CASES = ROOT / "scripts" / "mcp-parity" / "cases-assethold.json"
OUT = ROOT / "tests" / "parity" / "mcp-parity-assethold.json"

CLASS_METHOD = {
    "equities": "equity_cape",
    "bonds": "bond_real_yield",
    "housing": "housing_rent",
    "gold": "real_price_reversion",
    "commodities": "real_price_reversion",
    "cash": "cash_tbill",
}


def asset_class_value_anchor(a):
    from assethold.modules.asset_value.anchors import METHODS
    from assethold.modules.asset_value.projection import SCENARIOS, project, summarise

    method = CLASS_METHOD[a["asset_class"]]
    named = {s["name"]: s for s in a["scenarios"]}
    spec = {
        "horizon_years": a["horizon_years"],
        "classes": {a["asset_class"]: {"method": method, "inputs": a["inputs"]}},
        "scenarios": {
            s: {"basis": named[s]["basis"], "overrides": {a["asset_class"]: named[s].get("overrides", {})}}
            for s in SCENARIOS
        },
    }
    rows = project(spec)
    summary = summarise(rows)[a["asset_class"]]
    scenarios = []
    for row in rows:
        inputs = {**a["inputs"], **named[row["scenario"]].get("overrides", {})}
        anchor = METHODS[method](**inputs)
        scenarios.append({
            "scenario": row["scenario"],
            "real_return_pct_per_yr": row["real_return_pct_per_yr"],
            "income_yield_pct_per_yr": row["income_yield_pct_per_yr"],
            "real_growth_pct_per_yr": row["real_growth_pct_per_yr"],
            "price_vs_anchor_pct": row["price_vs_anchor_pct"],
            "diagnostics": dict(anchor.diagnostics),
        })
    return {
        "method": rows[0]["method"],
        "price_reverts_to_anchor": METHODS[method](**a["inputs"]).reverts,
        "scenarios": scenarios,
        "base_pct_per_yr": summary["base_pct_per_yr"],
        "low_pct_per_yr": summary["low_pct_per_yr"],
        "high_pct_per_yr": summary["high_pct_per_yr"],
        "price_vs_anchor_pct": summary["price_vs_anchor_pct"],
    }


ADAPTERS = {"asset_class_value_anchor": asset_class_value_anchor}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--assethold", required=True, type=Path, help="assethold checkout")
    repo = ap.parse_args(argv).assethold.resolve()
    if git(repo, "status", "--porcelain", "--untracked-files=no"):
        sys.exit("assethold checkout has local changes; use a clean checkout of main")

    from assethold.modules.asset_value import anchors

    if repo not in Path(anchors.__file__).resolve().parents:
        sys.exit(f"imported assethold from {anchors.__file__}, not from {repo}")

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
        "assethold": {
            "repository": "https://github.com/vamseeachanta/assethold",
            "commit": commit,
            "commit_is_origin_main": commit == git(repo, "rev-parse", "origin/main"),
            "generated": dt.date.today().isoformat(),
            "python": sys.version.split()[0],
        },
        "generator": "scripts/mcp-parity/generate_assethold.py",
        "not_compared": spec["not_compared"],
        "known_drift": spec["known_drift"],
        "tools": tools,
    }
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {sum(len(t['cases']) for t in tools.values())} cases, {commit[:12]}")


if __name__ == "__main__":
    main()
