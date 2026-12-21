"""Generate MCP parity expected values from the digitalmodel Python engine.

Reads the case inputs and per-output tolerances in
scripts/mcp-parity/cases/<tool>.json, runs each case through the digitalmodel
function that the Node tool ports (``portedFrom`` in mcp-server/tools/*.js), and
writes tests/parity/mcp-parity/<tool>.json with the expected values and the
digitalmodel commit they came from. ``--tool NAME`` (repeatable) regenerates only
those tools.

Each adapter in scripts/mcp-parity/adapters/<tool>.py passes the tool arguments to digitalmodel and renames the
returned fields to the Node result keys. Unit conversions are marked ``unit:``.
An adapter does no other arithmetic, so every expected value is a number that
digitalmodel itself computed. Outputs the Node tool computes on its own (for
example D/t, masses per metre, the decline forecast table) are not compared.

Usage, from the aceengineer-website root, with a clean digitalmodel checkout of
GitHub main:

    uv run --project ../digitalmodel --python 3.12 \
        python scripts/mcp-parity/generate.py --digitalmodel ../digitalmodel [--tool NAME]

The script refuses a dirty checkout. It records ``git rev-parse HEAD`` of the
checkout and whether that commit equals ``origin/main`` at generation time.
"""

from __future__ import annotations

import argparse
import datetime as dt
import importlib.util
import json
import math
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CASES_DIR = ROOT / "scripts" / "mcp-parity" / "cases"
ADAPTERS_DIR = ROOT / "scripts" / "mcp-parity" / "adapters"
OUT_DIR = ROOT / "tests" / "parity" / "mcp-parity"
HEADER = "_fixture.json"


# ---------------------------------------------------------------------------
# Adapters: tool arguments -> digitalmodel call -> Node result keys
# ---------------------------------------------------------------------------
#
# One module per tool in scripts/mcp-parity/adapters/<tool>.py, defining a
# function named after the tool. Each tool's cases are in
# scripts/mcp-parity/cases/<tool>.json and its expected values are written to
# tests/parity/mcp-parity/<tool>.json, so a new tool edits no shared file.


def load_adapter(tool):
    path = ADAPTERS_DIR / f"{tool}.py"
    if not path.exists():
        sys.exit(f"{tool}: no adapter at {path.relative_to(ROOT)}")
    spec = importlib.util.spec_from_file_location(f"mcp_parity_adapter_{tool}", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return getattr(module, tool)


# ---------------------------------------------------------------------------
# Flattening and output
# ---------------------------------------------------------------------------


def leaves(obj, path=""):
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield from leaves(v, f"{path}.{k}" if path else k)
    elif isinstance(obj, (list, tuple)):
        for i, v in enumerate(obj):
            yield from leaves(v, f"{path}[{i}]")
    else:
        if hasattr(obj, "item"):  # numpy scalar
            obj = obj.item()
        if isinstance(obj, bool) or obj is None or isinstance(obj, (str, int)):
            yield path, obj
        elif isinstance(obj, float):
            if not math.isfinite(obj):
                raise ValueError(f"non-finite value at {path}")
            yield path, obj
        else:
            yield path, str(obj)


def pattern(path):
    return re.sub(r"\[\d+\]", "[]", path)


def git(repo, *args):
    return subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True, text=True).stdout.strip()


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--digitalmodel", required=True, type=Path, help="digitalmodel checkout")
    ap.add_argument("--allow-dirty", action="store_true", help="for local experiments only")
    ap.add_argument("--tool", action="append", help="regenerate only this tool (repeatable)")
    ap.add_argument("--draft", action="store_true", help="read and write only drafts/ fixtures for an unmerged engine")
    args = ap.parse_args(argv)
    cases_dir = CASES_DIR / "drafts" if args.draft else CASES_DIR
    out_dir = OUT_DIR / "drafts" if args.draft else OUT_DIR

    repo = args.digitalmodel.resolve()
    if git(repo, "status", "--porcelain", "--untracked-files=no") and not args.allow_dirty:
        sys.exit("digitalmodel checkout has local changes; use a clean checkout of main")
    commit = git(repo, "rev-parse", "HEAD")
    try:
        origin_main = git(repo, "rev-parse", "origin/main")
    except subprocess.CalledProcessError:
        origin_main = None

    import digitalmodel

    pkg = Path(digitalmodel.__file__).resolve()
    if repo not in pkg.parents:
        sys.exit(f"imported digitalmodel from {pkg}, not from {repo}")

    header = json.loads((CASES_DIR / HEADER).read_text())
    wanted = set(args.tool or [])
    case_files = sorted(p for p in cases_dir.glob("*.json") if p.name != HEADER)
    known = {p.stem for p in case_files}
    if wanted - known:
        sys.exit(f"no cases for {sorted(wanted - known)} in {cases_dir.relative_to(ROOT)}")
    digitalmodel_block = {
        "repository": "https://github.com/vamseeachanta/digitalmodel",
        "commit": commit,
        "commit_is_origin_main": commit == origin_main,
        "generated": dt.date.today().isoformat(),
        "python": sys.version.split()[0],
    }
    written = 0
    for path in case_files:
        entry = json.loads(path.read_text())
        tool = entry["tool"]
        if path.stem != tool:
            sys.exit(f"{path.relative_to(ROOT)} names tool {tool}")
        if wanted and tool not in wanted:
            continue
        adapter = load_adapter(tool)
        outputs = entry["outputs"]
        cases = []
        for case in entry["cases"]:
            got = dict(leaves(adapter(case["arguments"])))
            unknown = sorted({pattern(p) for p in got} - set(outputs))
            if unknown:
                sys.exit(f"{tool}: adapter returned outputs without a tolerance: {unknown}")
            cases.append({"label": case["label"], "arguments": case["arguments"], "expected": got})
        doc = {
            "tool": tool,
            "digitalmodel": digitalmodel_block,
            "ported_from": entry["ported_from"],
            "outputs": outputs,
            "cases": cases,
        }
        for key in ("not_compared", "known_drift"):
            if key in entry:
                doc[key] = entry[key]
        output = out_dir / f"{tool}.json"
        output.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
        written += 1
        print(f"wrote {output.relative_to(ROOT)}: {len(cases)} cases")

    if not wanted and not args.draft:
        out_header = {
            "about": header["about"],
            "generator": "scripts/mcp-parity/generate.py",
            "not_compared": header["not_compared"],
            "known_drift": header.get("known_drift", {}),
        }
        (OUT_DIR / HEADER).write_text(json.dumps(out_header, indent=1, ensure_ascii=False) + "\n")
    print(f"{written} tools, digitalmodel {commit[:12]}")

if __name__ == "__main__":
    main()
