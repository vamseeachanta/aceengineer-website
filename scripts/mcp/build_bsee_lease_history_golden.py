"""Write the reference cases of bsee_lease_history, tests/js/fixtures/mcp-golden/bsee_lease_history.json.

The results come from the worldenergydata engine on the full BOEM archives, not from the bundled subset and never
from the Node tool. What only the tool adds (row_count, holding_count, first_row, units, the layout of source, the
warnings and the refusal texts) is written here by hand. The calls are the parity cases and the refusals below.

Use the retrieval run that the bundled records were built from. From the repository root, with a clean
worldenergydata checkout of main:

    uv run --frozen --project ../worldenergydata --python 3.12 \
        python scripts/mcp/build_bsee_lease_history_golden.py --worldenergydata ../worldenergydata --run RUN_FOLDER
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

from worldenergydata.bsee import boem_lease_history as engine

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "mcp-parity"))
from generate import git  # noqa: E402
from generate_worldenergydata import CASES, label_lease_events, lease_provenance  # noqa: E402

OUT = ROOT / "tests" / "js" / "fixtures" / "mcp-golden" / "bsee_lease_history.json"
ABOUT = ROOT / "mcp-server" / "data" / "bsee_lease_history.json"
REFERENCES = ["BOEM Data Center, raw lease files (lease owners, serial register, lease area block, deepwater qualified fields), "
              "https://www.data.boem.gov/Main/RawData.aspx"]
ENGINE_FIELDS = ("holders_by_lease", "holders_as_of", "holders_message", "holder_periods", "holders_source", "interest_check")
HAND_CHECK = (
    "The adapter labels BOEM events by interest and status. Hand checks against the text of the BOEM files. G36780: mv_serreg_leases record 30487 gives effective 11/1/2019, primary term to "
    "10/31/2029, status PROD, sale 253 of 8/21/2019; mv_lease_owners_main record 48, mv_serreg_lease_owners record 26524 and "
    "mv_serreg_lease_owner_remarks record 232755 each give company 00059 with 100 percent from 11/1/2019; mv_lease_area_block record 15971 "
    "gives MC 727 and PROD. Holders, from mv_serreg_lease_owner_remarks: for G28148, record 43122 gives company 00064 (Hunt Oil) 100 percent "
    "effective 5/1/2006, record 8483 gives company 02219 (Anadarko) 100 percent effective 2/1/2013, and records 2790 to 2794, effective 2/1/2014 and "
    "approved last of that date, on 1/23/2015, give 02219 30, 03228 (Venari) 10, 00056 (ConocoPhillips) 30, 00724 (Marathon) 10 and 02873 (Cobalt) "
    "20 percent; the next set is effective 1/1/2016. So Hunt Oil alone held it on 2010-01-01 and those five on 2015-06-01. For G10505, record 184588 "
    "gives company 00078 (Chevron U.S.A.) 100 percent effective 4/1/1990 and is the only owner record."
)


def warnings_for(args, r):
    out = []
    if "as_of" in args:
        if not r["rows"]:
            out.append("No record on file is dated on or before as_of.")
        out += [a["message"] for a in r["holders_by_lease"] if a["status"] in ("not_determinable", "shares_do_not_add_up")]
    else:
        unsettled = [p["lease_number"] for p in r["holder_periods"] if p["gaps"] or p["status"] == "not_determinable"]
        if unsettled:
            out.append(f"The records do not settle the owners of {', '.join(unsettled)} on every date. Read gaps and message in holder_periods.")
    flagged = r["interest_check"]["flagged_leases"]
    if flagged:
        out.append(f"BOEM lists owner shares that do not add up to 100 percent for {', '.join(flagged)}. Read interest_check.")
    return out


def refusals(about):
    retrieved = about["retrieved_utc"][:10]
    outside = (f"The records on file cover every lease on {about['coverage']['blocks']} blocks: those with a lease in force, or in BOEM's deepwater "
               "qualified field list, on the retrieval date. This does not mean that BOEM has no record")
    old = "A number without a letter is read as a G lease; find an old lease that has no letter by area and block"
    check_lease = "Check the lease number, or look the lease up by area and block."
    check_block = "Check the area code and block number."
    # label, arguments, text of the tool, whether the engine refuses the same call
    return [
        ("block that BOEM does not list", {"area": "MC", "block": 9999},
         f"block: not in the records on file for this area. {outside}. {check_block} Received: block 9999.", True),
        ("lease that BOEM does not list", {"lease": "G99999"}, f'lease: not in the records on file, received "G99999". {outside}. {check_lease}', True),
        ("old lease that BOEM numbers without a letter", {"lease": "00026"},
         f'lease: not in the records on file, received "00026". {outside}. {old}. {check_lease}', True),
        ("lease at BOEM but outside the records on file", {"lease": "G08003"},
         f'lease: not in the records on file, received "G08003". {outside}. {check_lease}', False),
        ("date that is not in the calendar", {"lease": "G36780", "as_of": "2023-02-30"},
         'as_of: "2023-02-30" is not a calendar date. Give a date that exists, as YYYY-MM-DD.', True),
        ("date after the retrieval", {"lease": "G36780", "as_of": "2026-12-20"},
         f"as_of must not be after {retrieved}, the date on which the BOEM files were retrieved, received 2026-12-20. "
         f"Give a date on or before {retrieved}, or leave as_of out.", True),
        ("both a lease and a block", {"lease": "G36780", "area": "GC", "block": 407},
         "lease: give either lease, or area with block, not both. Received: block 407.", True),
        ("area without a block", {"area": "GC"}, "block: give either lease, or area with block.", True),
    ]


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--worldenergydata", required=True, type=Path)
    ap.add_argument("--run", required=True, type=Path, help="folder with the four BOEM archives and manifest.json")
    a = ap.parse_args(argv)
    repo = a.worldenergydata.resolve()
    if git(repo, "status", "--porcelain", "--untracked-files=no") or git(repo, "rev-parse", "HEAD") != git(repo, "rev-parse", "origin/main"):
        sys.exit("use a clean worldenergydata checkout of origin/main")
    if repo not in Path(engine.__file__).resolve().parents:
        sys.exit(f"imported worldenergydata from {engine.__file__}, not from {repo}")
    about = json.loads(ABOUT.read_text(encoding="utf-8"))
    manifest = json.loads((a.run / "manifest.json").read_text(encoding="utf-8"))
    for name, entry in manifest["archives"].items():
        digest = hashlib.sha256((a.run / entry["file"]).read_bytes()).hexdigest()
        if digest != about["archives"][name]["sha256"]:
            sys.exit(f"{name}: not the archive that the bundled records were built from")
    full = engine.BoemLeaseSource(a.run)
    provenance = lease_provenance(about)
    source = {k: about[k] for k in ("publisher", "dataset", "licence", "terms_urls", "retrieved_utc", "archives", "coverage")}

    cases = []
    for case in json.loads(CASES.read_text(encoding="utf-8"))["tools"]["bsee_lease_history"]["cases"]:
        args = case["arguments"]
        r = engine.mcp_tool(dict(args), source=full, provenance=provenance)
        holdings = sum(len(p["holders"]) for p in r.get("holder_periods", []))
        if "error" in r or r["missing_members"] or len(r["rows"]) > 100 or holdings > 100:
            sys.exit(f"{case['label']}: refused, incomplete or longer than one reply")
        label_lease_events(r["rows"])
        result = {"query": r["query"], "leases": r["leases"], "row_count": len(r["rows"]), "first_row": 1, "rows": r["rows"]}
        result |= {k: r[k] for k in ENGINE_FIELDS if k in r}
        if "holder_periods" in r:
            result["holding_count"] = holdings
        result |= {"units": {"share_pct": "percent", "dates": "YYYY-MM-DD"}, "source": source}
        cases.append({"label": case["label"], "arguments": args,
                      "outcome": {"result": result, "warnings": warnings_for(args, r), "references": REFERENCES}})
    for label, args, text, engine_refuses in refusals(about):
        if ("error" in engine.mcp_tool(dict(args), source=full, provenance=provenance)) != engine_refuses:
            sys.exit(f"{label}: the engine does not answer as stated here")
        cases.append({"label": label, "arguments": args, "refused": f"Input refused. {text}"})

    basis = (
        f"Generated by scripts/mcp/build_bsee_lease_history_golden.py from worldenergydata.bsee.boem_lease_history.mcp_tool at "
        f"{git(repo, 'rev-parse', 'HEAD')}, run on the full BOEM archives whose addresses, SHA-256 and retrieval time are in result.source, not on "
        "the bundled subset. The engine refuses the same inputs, except G08003, a BOEM lease outside the bundled subset. row_count, holding_count, "
        "first_row, units, the layout of source, the warnings and the refusal texts are tool outputs, set by hand. " + HAND_CHECK
    )
    OUT.write_text(json.dumps({"tool": "bsee_lease_history", "review_basis": basis, "cases": cases}, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(cases)} cases")


if __name__ == "__main__":
    main()
