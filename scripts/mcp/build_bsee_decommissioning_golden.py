"""Golden cases for bsee_decommissioning_estimate (issue #919), never from the tool.

The result of each good case is the output of the worldenergydata engine,
worldenergydata.decommissioning.abex_lookup.mcp_tool, on the rows of the bundled snapshot;
the engine's tool, version and the day-dependent snapshot_age_days and stale are left out
(the tool gives the age in validity_range). The issue's rows of lease G02638 are asserted
against the snapshot CSV text. Refusal texts are this server's wording of the engine's
refusals (field name, then message) and of its schema check.

Also writes tests/js/fixtures/bsee-decommissioning-engine.json: the engine's leases and
groups for every lease and every field code of the snapshot, compared with the tool by
tests/js/mcp-tool-bsee-decommissioning-estimate.test.js.

    PYTHONPATH=../worldenergydata/packages/worldenergydata-decommissioning/src \
        python3 scripts/mcp/build_bsee_decommissioning_golden.py --worldenergydata ../worldenergydata
"""

from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import io
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "tests" / "js" / "fixtures" / "mcp-golden" / "bsee_decommissioning_estimate.json"
ALL = ROOT / "tests" / "js" / "fixtures" / "bsee-decommissioning-engine.json"
ABOUT = ROOT / "mcp-server" / "data" / "bsee_decommissioning_estimate.json"
# The NEXT_STEP pattern of mcp-server/server.js.
NEXT_STEP = r"\b(give|enter|add|use|omit|check|ask|divide|insert|increase|lengthen|shorten|split|leave|look|supply|correct|change|make|try|needs? an?|needs? a surface)\b"
# The issue's golden rows, as the curated table holds them.
ISSUE_LINES = (
    "G02638,MC194,platform,installed,411,1,FIXED,,47.114903,47.114903,P50,mv_decom_cost_totals LSE Platforms Decom Cost P50_COST + DTR_COST",
    "G02638,MC194,platform,site clearance,411,1,,,0.559178,0.000000,P50,mv_decom_cost_totals LSE Platforms Site Clear Cost P50_COST + DTR_COST",
    "G02638,MC194,platform,site clearance,411,1,,,0.619880,0.000000,P70,mv_decom_cost_totals LSE Platforms Site Clear Cost P70_COST + DTR_COST",
    "G02638,MC194,platform,site clearance,411,1,,,0.722721,0.000000,P90,mv_decom_cost_totals LSE Platforms Site Clear Cost P90_COST + DTR_COST",
)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--worldenergydata", type=Path, required=True)
    wed = parser.parse_args().worldenergydata.resolve()
    commit = subprocess.run(["git", "-C", str(wed), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    from worldenergydata.decommissioning.abex_lookup import lookup, mcp_tool

    about = json.loads(ABOUT.read_text(encoding="utf-8"))
    raw = gzip.decompress((ABOUT.parent / about["csv_file"]).read_bytes())
    assert hashlib.sha256(raw).hexdigest() == about["csv_sha256"]
    text = raw.decode("utf-8")
    rows = list(csv.DictReader(io.StringIO(text)))
    source = about["source"]
    manifest = {"retrieved_date": source["retrieved"], "sha256": source["table_sha256"],
                "sources": {"decomcost": {"sha256": source["archive_sha256"]}}}
    lines = text.splitlines()
    for line in ISSUE_LINES:
        assert line in lines, line

    def outcome(args):
        r = mcp_tool(dict(args), rows=rows, manifest=manifest)
        assert "error" not in r, r
        result = {k: v for k, v in r.items() if k not in ("tool", "version")}
        result["source"] = {k: v for k, v in r["source"].items() if k not in ("snapshot_age_days", "stale")}
        result["source"]["table"] = source["table"]
        references = [
            f"BSEE, {source['dataset']}, {source['address']} (archive sha256 {source['archive_sha256'][:12]}, retrieved "
            f"{source['retrieved']}); query rules {source['query_rules']}; terms {source['terms_url']}"
        ]
        return {"result": result, "warnings": [], "references": references}

    def refusal(args):
        error = mcp_tool(dict(args), rows=rows, manifest=manifest)["error"]
        text = f"Input refused. {error['field']}: {error['message']}."
        # The server's next step, added when the engine's message gives none (mcp-server/server.js, calculationRefusal).
        if not re.search(NEXT_STEP, error["message"], re.I):
            text += " Correct the inputs named above and call again."
        return text

    good = [
        ("lease G02638 (the tool example)", {"lease": "G02638"}),
        ("lease without G and leading zeros, '2638'", {"lease": "2638"}),
        ("field MC194, every lease on it", {"field": "MC194"}),
        ("lower case field with a space, 'mc 194'", {"field": "mc 194"}),
        ("G02638 platform installed at P90", {"lease": "G02638", "asset_class": "platform", "scope": "installed", "percentile": "P90"}),
        ("G02638 platform site clearance", {"lease": "G02638", "asset_class": "platform", "scope": "site clearance"}),
        ("G02638 wells", {"lease": "G02638", "asset_class": "well"}),
        ("the first lease of the table", {"lease": rows[0]["ASSET_OR_LEASE"]}),
    ]
    refusals = [
        ("refused: both lease and field", {"lease": "G02638", "field": "MC194"}),
        ("refused: a lease not in the deepwater table", {"lease": "G99999"}),
        ("refused: a field code on no lease", {"field": "ZZ999"}),
        ("refused: an asset class the lease does not have", {"lease": "G02638", "asset_class": "floating host"}),
    ]
    cases = [{"label": label, "arguments": args, "outcome": outcome(args)} for label, args in good]
    cases += [{"label": label, "arguments": args, "refused": refusal(args)} for label, args in refusals]
    doc = {
        "tool": "bsee_decommissioning_estimate",
        "review_basis": "Expected values are not the tool's: scripts/mcp/build_bsee_decommissioning_golden.py runs "
        f"worldenergydata.decommissioning.abex_lookup.mcp_tool at {commit[:12]} on the bundled Gulf rows of the BSEE "
        f"decommissioning cost estimates (retrieved {source['retrieved']}, archive sha256 {source['archive_sha256'][:12]}). "
        "Issue #919 gives lease G02638, field MC194: platform installed 47.115 USD million at P50, P70 and P90, block depth 411 m; "
        "platform site clearance 0.559, 0.620, 0.723; wells installed 12.465. Reference texts are this server's wording of the "
        "source in issue #919; refusal texts are this server's wording of the engine's refusals.",
        "cases": cases,
    }
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    leases = sorted({r["ASSET_OR_LEASE"] for r in rows})
    fields = sorted({c for r in rows for c in r["FIELD"].split("|") if c})
    everything = {
        "about": f"worldenergydata.decommissioning.abex_lookup.lookup at {commit[:12]} on the bundled snapshot rows, for every "
        "lease and every field code; written by scripts/mcp/build_bsee_decommissioning_golden.py, never from the tool.",
        "leases": {l: lookup(rows, lease=l)["groups"] for l in leases},
        "fields": {f: lookup(rows, field=f)["leases"] for f in fields},
    }
    ALL.write_text(json.dumps(everything, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(cases)} cases; {ALL.relative_to(ROOT)}: {len(leases)} leases, {len(fields)} fields")


if __name__ == "__main__":
    main()
