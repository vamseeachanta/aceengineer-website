"""Cut the worldenergydata operator production table for offshore_operator_production (issue #921).

Reads data/modules/offshore_value_chain/curated/offshore_production_by_operator.csv from a worldenergydata
checkout and writes, without changing any value:

- mcp-server/data/offshore_operator_production.csv: every row, with the long NOTES text replaced by a note id;
- mcp-server/data/offshore_operator_production.json: the notes, the sha256 of the source table and of the cut,
  the worldenergydata commit and the source terms;
- tests/js/fixtures/offshore-operator-production-expected.json: the expected numbers of the golden cases,
  computed here with Python's csv module from the source table, not by the tool.

Usage, from the repository root:

    python scripts/mcp/build_offshore_operator_production.py --worldenergydata ../worldenergydata
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE = "data/modules/offshore_value_chain/curated/offshore_production_by_operator.csv"
DATA = ROOT / "mcp-server" / "data"
GOLDEN = ROOT / "tests" / "js" / "fixtures" / "offshore-operator-production-expected.json"
HEADER = ["region", "operator", "row_type", "year", "liquids_kbd", "gas_mmcfd", "gas_kboed", "total_kboed",
          "boe_rule", "months_covered", "source_url", "source_locator", "access_date", "note_id"]
VOLUMES = ["liquids_kbd", "gas_mmcfd", "gas_kboed", "total_kboed"]

# Terms as the issue records them; worldenergydata records no licence for ANP or Sodir.
TERMS = {
    "US Gulf": {
        "publisher": "Bureau of Safety and Environmental Enforcement (BSEE)",
        "terms": "US federal government work",
    },
    "Brazil": {
        "publisher": "Agencia Nacional do Petroleo, Gas Natural e Biocombustiveis (ANP), open data on gov.br",
        "terms": "ANP open data; licence not recorded in worldenergydata (to confirm before release)",
    },
    "Norway": {
        "publisher": "Norwegian Offshore Directorate (Sodir) FactPages",
        "terms": "Norwegian Licence for Open Government Data (NLOD) per the publisher; not recorded in worldenergydata "
                 "(to confirm before release)",
        "attribution": "Contains data under the Norwegian licence for Open Government data (NLOD) distributed by the "
                       "Norwegian Offshore Directorate.",
    },
}


def golden_case(rows, region, year, operator=None, top_n=None):
    """Expected result, from the source rows only."""
    sel = [r for r in rows if r["REGION"] == region and int(r["YEAR"]) == year]
    total = next(r for r in sel if r["ROW_TYPE"] == "region_total")
    ops = sorted((r for r in sel if r["ROW_TYPE"] == "operator"), key=lambda r: -float(r["TOTAL_KBOED"]))
    out = []
    for rank, r in enumerate(ops, start=1):
        out.append({
            "operator": r["OPERATOR"],
            "rank": rank,
            "liquids_kbd": float(r["LIQUIDS_KBD"]),
            "gas_mmcfd": float(r["GAS_MMCFD"]),
            "gas_kboed": float(r["GAS_KBOED"]),
            "total_kboed": float(r["TOTAL_KBOED"]),
            "share_of_region_pct": round(100 * float(r["TOTAL_KBOED"]) / float(total["TOTAL_KBOED"]), 1),
        })
    if operator is not None:
        out = [o for o in out if o["operator"].lower() == operator.lower()]
    if top_n is not None:
        out = out[:top_n]
    return {"region_total_kboed": float(total["TOTAL_KBOED"]), "operators": out}


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--worldenergydata", type=Path, required=True)
    args = p.parse_args()
    src = args.worldenergydata / SOURCE
    raw = src.read_bytes()
    commit = subprocess.run(["git", "-C", str(args.worldenergydata), "rev-parse", "HEAD"], capture_output=True,
                            text=True, check=True).stdout.strip()
    rows = list(csv.DictReader(io.StringIO(raw.decode("utf-8"))))
    notes: dict[str, str] = {}
    buf = io.StringIO(newline="")
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(HEADER)
    for r in rows:
        if r["BASIS"] != "operated" or r["SOURCE_TYPE"] != "regulator":
            raise SystemExit(f"unexpected basis or source type in {r['REGION']} {r['YEAR']} {r['OPERATOR']}")
        note_id = next((k for k, v in notes.items() if v == r["NOTES"]), None)
        if note_id is None:
            note_id = f"n{len(notes) + 1}"
            notes[note_id] = r["NOTES"]
        w.writerow([r["REGION"], r["OPERATOR"], r["ROW_TYPE"], r["YEAR"], r["LIQUIDS_KBD"], r["GAS_MMCFD"],
                    r["GAS_KBOED"], r["TOTAL_KBOED"], r["BOE_RULE"], r["MONTHS_COVERED"], r["SOURCE_URL"],
                    r["SOURCE_LOCATOR"], r["ACCESS_DATE"], note_id])
    cut = buf.getvalue()
    (DATA / "offshore_operator_production.csv").write_text(cut, encoding="utf-8", newline="")
    sidecar = {
        "schema": "offshore_operator_production.v1",
        "about": f"Cut of worldenergydata {SOURCE} (issue #921): every row and value unchanged, the NOTES text moved "
                 "to notes and replaced by note_id. Built by scripts/mcp/build_offshore_operator_production.py.",
        "worldenergydata_commit": commit,
        "derived_from": SOURCE,
        "source_sha256": hashlib.sha256(raw).hexdigest(),
        "csv": "offshore_operator_production.csv",
        "csv_sha256": hashlib.sha256(cut.encode("utf-8")).hexdigest(),
        "rows": len(rows),
        "basis": "operated: all output of the fields each operator runs, gross, by the entity the regulator names",
        "access_date": sorted({r["ACCESS_DATE"] for r in rows}),
        "regions": TERMS,
        "notes": notes,
    }
    (DATA / "offshore_operator_production.json").write_text(json.dumps(sidecar, indent=2, ensure_ascii=False) + "\n",
                                                            encoding="utf-8")
    cases = [
        ("Brazil 2025, top 2 (issue #921: rank 1 total 4,289.046 kboe/d, 92.2 %; rank 2 79.570 kboe/d)",
         {"region": "Brazil", "year": 2025, "top_n": 2}),
        ("US Gulf 2024, top 3", {"region": "US Gulf", "year": 2024, "top_n": 3}),
        ("Norway 2019, Equinor Energy AS", {"region": "Norway", "year": 2019, "operator": "Equinor Energy AS"}),
        ("US Gulf 2019, all listed operators", {"region": "US Gulf", "year": 2019}),
    ]
    golden = {
        "tool": "offshore_operator_production",
        "review_basis": "Expected values are not the tool's: scripts/mcp/build_offshore_operator_production.py reads "
                        f"worldenergydata {SOURCE} at {commit[:12]} with Python's csv module, ranks the operator rows "
                        "of a region and year by TOTAL_KBOED and divides by the published region_total row. Issue "
                        "#921 golden rows: Brazil 2025 rank 1 liquids 3,347.831 kb/d, gas 5,284.5 MMcf/d, total "
                        "4,289.046 kboe/d, 92.2 % of 4,654.191 kboe/d; rank 2 79.570 kboe/d.",
        "cases": [{"label": label, "arguments": a,
                   "expected": golden_case(rows, a["region"], a["year"], a.get("operator"), a.get("top_n"))}
                  for label, a in cases],
    }
    GOLDEN.write_text(json.dumps(golden, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
