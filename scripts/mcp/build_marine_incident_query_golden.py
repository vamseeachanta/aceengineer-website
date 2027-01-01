"""Golden cases for marine_incident_query (issue #920), never from the tool.

The result of each good case is the output of the worldenergydata engine,
worldenergydata.marine_safety.incident_query_mcp.mcp_tool, on its own snapshot
(data/modules/marine_safety/mcp/marine_incident_snapshot.csv), renamed to the fields of
this server: the snapshot file name and worldenergydata commit come from
mcp-server/data/marine_incident_query.json, and the engine's tool, tool_version,
function and snapshot_label are left out. The tool renames input and total,
labels the count as reported occurrences and explains month precision.
Each count is also recounted here with
Python's csv module. Warning, reference and refusal texts are this server's wording of the
limits and refusals listed in issue #920.

    uv run --frozen --project ../worldenergydata --python 3.12 \
        python scripts/mcp/build_marine_incident_query_golden.py --worldenergydata ../worldenergydata
"""

from __future__ import annotations

import argparse
import csv
import json
import subprocess
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "tests" / "js" / "fixtures" / "mcp-golden" / "marine_incident_query.json"
DESCRIPTION = ROOT / "mcp-server" / "data" / "marine_incident_query.json"
FILTERS = ("vessel_type", "incident_type", "region")
COUNTS_NOT_RATES = ("These are counts of reported occurrences, not rates: no fleet size or exposure is on file. Reporting practice and "
                    "the source classification change over time.")


def recount(rows, args):
    """Count with csv rows directly, independently of the engine."""
    match = [r for r in rows if r["source"] == args["source"] and args["start_year"] <= int(r["year"]) <= args["end_year"]
             and all(r[f] == args[f] for f in FILTERS if f in args)]
    return len(match), Counter(int(r["year"]) for r in match)


def outcome(mcp_tool, rows, about, args):
    """Use the pinned engine, its CSV rows and description, and a supported JSON query validated by mcp_tool."""
    r = mcp_tool(dict(args))
    total, by_year = recount(rows, args)
    assert r["total"] == total and all(y["count"] == by_year.get(y["year"], 0) for y in r["count_by_year"]), args
    held = about["sidecar"]["sources"][args["source"]]
    source = {k: r["source"][k] for k in ("publisher", "address", "retrieval_date", "licence", "attribution", "raw_files")}
    source |= {"snapshot": about["snapshot_file"], "snapshot_sha256": r["source"]["snapshot_sha256"],
               "years_held": r["source"]["years_held"], "worldenergydata_commit": about["worldenergydata_commit"]}
    assert r["count_unit"] == "incidents"
    result = {"query": r["input"], "count_unit": "reported occurrences", "occurrence_count": r["total"]}
    result |= {k: r[k] for k in ("count_by_year", "count_by_year_and_type", "records", "records_truncated")}
    order = "newest month first, then source ID descending"
    result["records_order"] = f"{order}, at most 50"
    result["data_kind"] = r["data_kind"]
    result["notes"] = r["notes"] + [
        "Reported marine occurrences (casualties and incidents) are counted together. The snapshot lacks severity, "
        "so collision counts include near misses and contact with objects.",
        "MAIB rounds each occurrence date down to the first day of the month. The event day and order within a month are unknown.",
    ]
    result["source"] = source
    last_month = max(x["date"][:7] for x in rows if x["source"] == args["source"])
    warnings = []
    if args["end_year"] == held["last_year"] and last_month < f"{held['last_year']}-12":
        warnings.append(f"{held['last_year']} is a part year. The latest occurrence month held is {last_month}. "
                        "Do not compare its count with full years.")
    if total > 50:
        warnings.append(f"All {total} matches are counted. Only 50 are listed, {order}.")
    warnings.append(COUNTS_NOT_RATES)
    sidecar = about["sidecar"]
    references = [
        f"{held['publisher']}, occurrence data, {held['address']} (retrieved {held['retrieval_date']}). {held['attribution']}",
        f"Snapshot: worldenergydata {about['worldenergydata_path']} at {about['worldenergydata_commit'][:12]}, built by "
        f"{sidecar['builder']} with worldenergydata.marine_safety.cross_database",
    ]
    return {"result": result, "warnings": warnings, "references": references}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--worldenergydata", type=Path, required=True)
    wed = parser.parse_args().worldenergydata.resolve()
    commit = subprocess.run(["git", "-C", str(wed), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    about = json.loads(DESCRIPTION.read_text(encoding="utf-8"))
    if commit != about["worldenergydata_commit"]:
        raise SystemExit(f"worldenergydata is at {commit}, the snapshot copy is from {about['worldenergydata_commit']}")
    from worldenergydata.marine_safety.incident_query_mcp import mcp_tool

    with open(wed / about["worldenergydata_path"], newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    good = [
        ("MAIB groundings 2021 to 2022 (the tool example: 190 and 124)",
         {"source": "maib", "start_year": 2021, "end_year": 2022, "incident_type": "grounding"}),
        ("all MAIB occurrences 2020 to 2026 (9,042; part year 2026)", {"source": "maib", "start_year": 2020, "end_year": 2026}),
        ("MAIB fishing vessels 2024 (134)", {"source": "maib", "start_year": 2024, "end_year": 2024, "vessel_type": "fishing"}),
        ("MAIB fishing-vessel fires 2025, no match",
         {"source": "maib", "start_year": 2025, "end_year": 2025, "incident_type": "fire", "vessel_type": "fishing"}),
    ]
    refused = [
        ("refused: a source without a real snapshot", {"source": "tsb", "start_year": 2020, "end_year": 2022},
         "Input refused. source: tsb is not held in the snapshot (held: maib); refused. Correct the inputs named above and call again."),
        ("refused: a year before the snapshot", {"source": "maib", "start_year": 2019, "end_year": 2021},
         "Input refused. start_year: 2019 is outside the maib years held in the snapshot, 2020-2026; refused, not clipped. "
         "Received: start_year 2019. Correct the inputs named above and call again."),
        ("refused: end before start", {"source": "maib", "start_year": 2022, "end_year": 2021},
         "Input refused. end_year: must not be before start_year. Received: start_year 2022; end_year 2021. "
         "Correct the inputs named above and call again."),
        ("refused: MAIB cannot separate people overboard",
         {"source": "maib", "start_year": 2025, "end_year": 2025, "incident_type": "man_overboard"},
         "Input refused. incident_type: man_overboard is unavailable because the MAIB snapshot does not identify people "
         "overboard separately. Correct the inputs named above and call again."),
        ("refused: a sea region for MAIB", {"source": "maib", "start_year": 2021, "end_year": 2021, "region": "north_sea"},
         "Input refused. region: maib gives a coastal state, not a sea region; refused rather than count all UK waters as one sea. "
         "Correct the inputs named above and call again."),
    ]
    cases = [{"label": label, "arguments": args, "outcome": outcome(mcp_tool, rows, about, args)} for label, args in good]
    cases += [{"label": label, "arguments": args, "refused": text} for label, args, text in refused]
    doc = {
        "tool": "marine_incident_query",
        "review_basis": "Expected values are not the tool's: scripts/mcp/build_marine_incident_query_golden.py runs "
        f"worldenergydata.marine_safety.incident_query_mcp.mcp_tool at {commit[:12]} on its snapshot and recounts every case with "
        "Python's csv module: MAIB groundings 2021 = 190, 2022 = 124; all occurrences 2020 to 2026 = 9,042; fishing vessels 2024 = 134. "
        "Warning, reference and refusal texts are this server's wording of the limits and refusals listed in issue #920.",
        "cases": cases,
    }
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(cases)} cases")


if __name__ == "__main__":
    main()
