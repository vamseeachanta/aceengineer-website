"""Golden cases for bsee_field_reserves (issue #918), never from the tool.

The result of each good case is the output of the worldenergydata engine,
worldenergydata.bsee.fieldreserves_loader.mcp_tool, on the rows of the bundled snapshot
read by the engine's own load_field_reserves_snapshot; the engine's tool and version are
left out. The server clarifies the vintage in the first note and adds balance warnings.
The MC807 2024 row is asserted against the CSV text of the snapshot. Reference
texts are this server's wording of the source in issue #918; refusal texts are this
server's wording (schema check, and the engine's two lookup refusals with the candidates
written into the message).

    uv run --frozen --project ../worldenergydata --python 3.12 \
        python scripts/mcp/build_bsee_field_reserves_golden.py --worldenergydata ../worldenergydata
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "tests" / "js" / "fixtures" / "mcp-golden" / "bsee_field_reserves.json"
ABOUT = ROOT / "mcp-server" / "data" / "bsee_field_reserves.json"
# BOEM 2024 Hist.zip, sheet 2024 OFFLDHIST: MC807, 2024, discovered 1989, PDP.
ISSUE_LINE = ("MC807,2024,1989,2102900219.0,2657588093.0,2575780666.0,1799275551.0,2283699055.0,2205627696.0,"
              "303624668.0,373889038.0,370152970.0,PDP")


def load(about: dict, raw: bytes):
    """The engine's own snapshot reader, on the bundled rows."""
    from worldenergydata.bsee.fieldreserves_loader import SNAPSHOT_CSV, SNAPSHOT_SIDECAR, load_field_reserves_snapshot

    with tempfile.TemporaryDirectory() as tmp:
        (Path(tmp) / SNAPSHOT_CSV).write_bytes(raw)
        sidecar = {"csv_sha256": about["csv_sha256"], "rows": about["rows"], "source": about["source"]}
        (Path(tmp) / SNAPSHOT_SIDECAR).write_text(json.dumps(sidecar), encoding="utf-8")
        return load_field_reserves_snapshot(tmp)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--worldenergydata", type=Path, required=True)
    wed = parser.parse_args().worldenergydata.resolve()
    commit = subprocess.run(["git", "-C", str(wed), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    from worldenergydata.bsee.fieldreserves_loader import mcp_tool

    about = json.loads(ABOUT.read_text(encoding="utf-8"))
    raw = gzip.decompress((ABOUT.parent / about["csv_file"]).read_bytes())
    assert hashlib.sha256(raw).hexdigest() == about["csv_sha256"]
    assert ISSUE_LINE in raw.decode("utf-8").splitlines(), "MC807 2024 row"
    history, source = load(about, raw)
    codes = sorted(set(history["FIELD_NAME_CODE"].str.upper()))

    def outcome(args: dict[str, str]):
        """One exact field code accepted by the engine's field schema and lookup."""
        r = mcp_tool(args, history=history, source=source)
        assert "error" not in r, r
        result = {k: v for k, v in r.items() if k not in ("tool", "version")}
        result["notes"][0] = (
            "BOEM reports estimates as of December 31 of each available year. The 2024 vintage omits 2020 through 2022. "
            "as_of_year is the latest year listed for the field."
        )
        warnings = []
        if result["field_code"] == "EI330":
            # Independent differences from the 2024 OFFLDHIST row, in bbl and Mcf.
            warnings = [
                f"EI330 (2024) oil reserves do not balance. Original minus cumulative is {501101590 - 533410178:,} bbl. "
                "BOEM reports 31,314,736 bbl remaining.",
                f"EI330 (2024) gas reserves do not balance. Original minus cumulative is {1984710181 - 1994413913:,} Mcf. "
                "BOEM reports 65,469,503 Mcf remaining.",
            ]
        references = [
            f"BOEM, {source['dataset']}, {source['address']}, member \"{source['member']}\", sheet {source['sheet']} (file dated "
            f"{source['member_modified'][:10]}, retrieved {source['retrieved_utc'][:10]}); terms {source['terms_url']}"
        ]
        return {"result": result, "warnings": warnings, "references": references}

    def refusal(args):
        error = mcp_tool(dict(args), history=history, source=source)["error"]
        assert error["field"] == "field", error
        code = "".join(args["field"].split()).upper()
        if error["candidate_count"] == 0:
            return (f"Input refused. No field {code} in the BOEM reserve history ({len(codes)} fields, as of December 31, 2024). "
                    "Check the code: it is usually the area code and block of the discovery, such as MC807.")
        shown = error["candidates"]
        more = f" (the first {len(shown)})" if error["candidate_count"] > len(shown) else ""
        return (f"Input refused. {code} is not one field code; {error['candidate_count']} fields match: {', '.join(shown)}{more}. "
                "Give one of them as field.")

    good = [
        ("MC807, as of 2024 (the tool example)", {"field": "MC807"}),
        ("lower case with spaces, ' mc 807 '", {"field": " mc 807 "}),
        ("GC640, a deepwater field", {"field": "GC640"}),
        ("EI330, a shelf field with a long history", {"field": "EI330"}),
        ("the first field code in the history", {"field": codes[0]}),
    ]
    lookups = [
        ("refused: a partial code lists the matching fields", {"field": "MC80"}),
        ("refused: an unknown code", {"field": "QQ123"}),
    ]
    schema = [
        ("refused: digits only", {"field": "807"},
         'Input refused. field: must match the pattern ^ *[A-Za-z]{2} ?[0-9]{0,4}[A-Za-z]? *$, received "807". '
         "Use the format given in the field description."),
        ("refused: an extra field", {"field": "MC807", "year": 2020},
         "Input refused. unknown field \"year\": use only the fields in the tool's schema (field)."),
    ]
    cases = [{"label": label, "arguments": args, "outcome": outcome(args)} for label, args in good]
    cases += [{"label": label, "arguments": args, "refused": refusal(args)} for label, args in lookups]
    cases += [{"label": label, "arguments": args, "refused": text} for label, args, text in schema]
    doc = {
        "tool": "bsee_field_reserves",
        "review_basis": "Expected values are not the tool's: scripts/mcp/build_bsee_field_reserves_golden.py runs "
        f"worldenergydata.bsee.fieldreserves_loader.mcp_tool at {commit[:12]} on the bundled rows of the BOEM 2024 reserve history "
        f"(retrieved {source['retrieved_utc'][:10]}, archive sha256 {source['archive_sha256'][:12]}), read by the engine's "
        "load_field_reserves_snapshot. The MC807 2024 row holds in the source: original oil 2,102,900,219 bbl, cumulative "
        "1,799,275,551 bbl, remaining 303,624,668 bbl (original less cumulative). The server states the vintage in the first "
        "note. EI330 warnings use the 2024 row's original minus cumulative oil and gas. Reference texts are this server's wording of the "
        "source in issue #918; refusal texts are this server's wording of the engine's refusals and of its schema check.",
        "cases": cases,
    }
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(cases)} cases")


if __name__ == "__main__":
    main()
