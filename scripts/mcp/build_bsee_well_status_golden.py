"""Golden cases for bsee_well_status (issue #917), never from the tool.

The result of each good case is the output of the worldenergydata engine,
worldenergydata.bsee.borehole_status.mcp_tool, on the rows of the bundled snapshot read
by the engine's own load_well_status_snapshot; the engine's tool and version are left out
and its message is named not_found, as in the tool. The issue #917 golden row is asserted
against the bundled snapshot CSV row. Warning and reference texts are this server's wording
of the limits in issue #917; the two refusal texts are this server's schema-check wording.

    uv run --frozen --project ../worldenergydata --python 3.12 \
        python scripts/mcp/build_bsee_well_status_golden.py --worldenergydata ../worldenergydata
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "tests" / "js" / "fixtures" / "mcp-golden" / "bsee_well_status.json"
ABOUT = ROOT / "mcp-server" / "data" / "bsee_well_status.json"
STATUS_URL = "https://www.data.bsee.gov/Main/HtmlPage.aspx?page=boreholeFields"
# Issue #917: API 608124005900 -> COM, spud 2013-02-24, water 5,189 ft, MD 23,217 ft, TVD 21,452 ft, WR 29, lease G16942.
ISSUE_LINE = "608124005900,A012,ST00BP00,20130224,G16942,23217,21452,WR 0029,WR 0029,"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--worldenergydata", type=Path, required=True)
    wed = parser.parse_args().worldenergydata.resolve()
    commit = subprocess.run(["git", "-C", str(wed), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    from worldenergydata.bsee.borehole_status import load_well_status_snapshot, mcp_tool

    about = json.loads(ABOUT.read_text(encoding="utf-8"))
    raw = gzip.decompress((ABOUT.parent / about["csv_file"]).read_bytes())
    assert hashlib.sha256(raw).hexdigest() == about["csv_sha256"]
    text = raw.decode("utf-8")
    assert any(line.startswith(ISSUE_LINE) and ",COM,05189," in line for line in text.splitlines()), "issue #917 golden row"
    rows = load_well_status_snapshot(io.StringIO(text))
    source = about["source"]

    def outcome(args):
        r = mcp_tool(dict(args), rows=rows, source=source)
        # Stated departure from the engine: area and block are cut at the 2-character area of the BSEE layout.
        for bore in r["bores"]:
            row = next(x for x in rows if x["API Well Number"] == bore["api12"])
            for side in ("surface", "bottom"):
                cell = row[f"{side.capitalize()} Area + Block"]
                bore[f"{side}_area"] = cell[:2].strip() or None
                bore[f"{side}_block"] = cell[2:].strip() or None
        result = {k: r[k] for k in ("query", "found", "bores", "status_definitions_url", "notes", "source")}
        warnings = []
        if "message" in r:
            result["not_found"] = r["message"]
            warnings.append(f"{r['message']}. The snapshot holds {about['rows']} bores of the file retrieved {source['retrieved']}; "
                            "a bore added later is not in it.")
        masked = [b["api12"] for b in r["bores"] if b["masked_in_source"]]
        if masked:
            warnings.append(f"BSEE masks depths of {', '.join(masked)} (published as #####); those fields are null and named in "
                            "masked_in_source.")
        references = [
            f"BSEE, {source['dataset']}, {source['address']} (file dated {source['member_modified'][:10]}, retrieved "
            f"{source['retrieved']}); terms {source['terms_url']}",
            f"Status codes: {STATUS_URL}",
        ]
        return {"result": result, "warnings": warnings, "references": references}

    good = [
        ("API-12 608124005900, completed (issue #917 golden row; the tool example)", {"api": "608124005900"}),
        ("10-digit API 6081240020, every bore of the well", {"api": "6081240020"}),
        ("leading-zero API-12 012032016500", {"api": "012032016500"}),
        ("masked depths, API-12 177034089400", {"api": "177034089400"}),
        ("addition block, API-12 427024000100: MUA0029 is area MU, block A0029", {"api": "427024000100"}),
        ("unknown API-12 608124999999, found false", {"api": "608124999999"}),
    ]
    refused = [
        ("refused: an 11-digit API", {"api": "60812400590"},
         'Input refused. api: must match the pattern ^[0-9]{10}([0-9]{2})?$, received "60812400590". '
         "Use the format given in the field description."),
        ("refused: an extra field", {"api": "608124005900", "depth_ft": 100},
         "Input refused. unknown field \"depth_ft\": use only the fields in the tool's schema (api)."),
    ]
    cases = [{"label": label, "arguments": args, "outcome": outcome(args)} for label, args in good]
    cases += [{"label": label, "arguments": args, "refused": text} for label, args, text in refused]
    doc = {
        "tool": "bsee_well_status",
        "review_basis": "Expected values are not the tool's: scripts/mcp/build_bsee_well_status_golden.py runs "
        f"worldenergydata.bsee.borehole_status.mcp_tool at {commit[:12]} on the bundled rows of BSEE 5010.txt (retrieved "
        f"{source['retrieved']}, archive sha256 {source['archive_sha256'][:12]}), read by the engine's load_well_status_snapshot. "
        "The issue #917 golden row matches the snapshot CSV: API 608124005900, status COM, spud 2013-02-24, water depth 5,189 ft, "
        "MD 23,217 ft, TVD 21,452 ft, WR 29, lease G16942. Warning and reference texts are this server's wording of the limits in "
        "issue #917; refusal texts are this server's schema-check wording. Area and block are cut at the 2-character area of the "
        "BSEE layout (the engine splits on spaces, which puts an addition block such as MUA0029 into the area).",
        "cases": cases,
    }
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(cases)} cases")


if __name__ == "__main__":
    main()
