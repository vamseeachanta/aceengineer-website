"""Cut the worldenergydata operator production table for offshore_operator_production (issue #921).

Reads data/modules/offshore_value_chain/curated/offshore_production_by_operator.csv from a worldenergydata
checkout at the pinned revision. Only US Gulf and Norway are released. The script writes:

- mcp-server/data/offshore_operator_production.csv: selected rows unchanged except NOTES becomes a note id;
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
import re
import subprocess
import sys
from numbers import Integral
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from reusable.tool_test_builder import check, parse_number, rows as nonempty_rows, text  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
COMMIT = "2d9a2c7ffd86f84264e857b1c31f36b3d26c3aa7"
SOURCE = "data/modules/offshore_value_chain/curated/offshore_production_by_operator.csv"
DATA = ROOT / "mcp-server" / "data"
GOLDEN = ROOT / "tests" / "js" / "fixtures" / "offshore-operator-production-expected.json"
HEADER = ["region", "operator", "row_type", "year", "liquids_kbd", "gas_mmcfd", "gas_kboed", "total_kboed",
          "boe_rule", "months_covered", "source_url", "source_locator", "access_date", "note_id"]
VOLUMES = ["LIQUIDS_KBD", "GAS_MMCFD", "GAS_KBOED", "TOTAL_KBOED"]

# Release allowlist. The ANP production pages carry CC BY-ND 3.0. Keep Brazil
# out of every output pending a decision on reuse of transformed data (#921).
TERMS = {
    "US Gulf": {
        "publisher": "Bureau of Safety and Environmental Enforcement (BSEE)",
        "terms": "US federal government work",
    },
    "Norway": {
        "publisher": "Norsk Petroleum",
        "operator_publisher": "Norwegian Offshore Directorate (Sodir) FactPages",
        "terms": "Norwegian Licence for Open Government Data (NLOD), https://data.norge.no/nlod/en/2.0. "
                 "Norsk Petroleum requires the date, source and link for the regional table.",
        "attribution": "Contains data under the Norwegian licence for Open Government data (NLOD) distributed by the "
                       "Norwegian Offshore Directorate.",
    },
}


def golden_case(rows, region, year, operator=..., top_n=...):
    """Released CSV rows with nonnegative decimal volumes, a region in TERMS and year 2019–2025.

    Year and top_n (1–25) accept Python and NumPy integers. Omit either optional
    filter or supply a listed operator (1–120 characters) and/or a valid limit.
    """
    check(isinstance(region, str) and region in TERMS, "region must be released")
    for field, value, lo, hi in (("year", year, 2019, 2025), ("top_n", 1 if top_n is ... else top_n, 1, 25)):
        # NumPy timedeltas also implement Integral. Only signed/unsigned integer dtypes qualify.
        check(isinstance(value, Integral) and not isinstance(value, bool)
              and getattr(getattr(value, "dtype", None), "kind", "i") in ("i", "u") and lo <= value <= hi,
              f"{field} must be an integer from {lo} to {hi}")
    sel = []
    for row in nonempty_rows(rows):
        check(isinstance(row, dict) and text(row.get("REGION")) in TERMS, "invalid region in source rows")
        check(re.fullmatch(r"[0-9]{4}", text(row.get("YEAR"))), "invalid YEAR")
        check(text(row.get("ROW_TYPE")) in ("operator", "other", "region_total"), "invalid ROW_TYPE")
        text(row.get("OPERATOR"))
        for column in VOLUMES:
            token = row.get(column)
            check(isinstance(token, str) and re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", token),
                  f"invalid or missing {column}")
            parse_number(token)
        if row["REGION"] == region and row["YEAR"] == str(year):
            sel.append(row)
    totals = [r for r in sel if r["ROW_TYPE"] == "region_total"]
    check(len(totals) == 1 and float(totals[0]["TOTAL_KBOED"]) > 0, "year needs one positive region total")
    total = totals[0]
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
    if operator is not ...:
        check(isinstance(operator, str) and 1 <= len(operator) <= 120, "invalid operator")
        out = [o for o in out if o["operator"].lower() == operator.strip().lower()]
        check(out, "operator is not listed")
    if top_n is not ...:
        out = out[:top_n]
    return {"region_total_kboed": float(total["TOTAL_KBOED"]), "operators": out}


def main() -> None:
    """Read the pinned CSV from a local worldenergydata Git repository supplied by path."""
    p = argparse.ArgumentParser()
    p.add_argument("--worldenergydata", type=Path, required=True)
    args = p.parse_args()
    raw = subprocess.check_output(["git", "-C", str(args.worldenergydata), "show", f"{COMMIT}:{SOURCE}"])
    source = csv.DictReader(io.StringIO(raw.decode("utf-8")))
    required = {name.upper() for name in HEADER[:-1]} | {"NOTES", "BASIS", "SOURCE_TYPE"}
    missing = required.difference(source.fieldnames or [])
    check(not missing, f"missing source columns {sorted(missing)}")
    rows = [r for r in source if text(r["REGION"]) in TERMS]
    check({r["REGION"] for r in rows} == set(TERMS), "missing released region")
    # Validate the released rows and compute the reference values before writing any files.
    cases = [
        ("US Gulf 2025, top 2", {"region": "US Gulf", "year": 2025, "top_n": 2}),
        ("US Gulf 2024, top 3", {"region": "US Gulf", "year": 2024, "top_n": 3}),
        ("Norway 2019, Equinor Energy AS", {"region": "Norway", "year": 2019, "operator": "Equinor Energy AS"}),
        ("US Gulf 2019, all listed operators", {"region": "US Gulf", "year": 2019}),
    ]
    golden = {
        "tool": "offshore_operator_production",
        "review_basis": f"Python csv reads US Gulf and Norway from worldenergydata {SOURCE} at {COMMIT[:12]}. "
                        "scripts/mcp/build_offshore_operator_production.py ranks operator rows by TOTAL_KBOED and "
                        "divides each by the calculated region total for that year.",
        "cases": [{"label": label, "arguments": a, "expected": golden_case(rows, **a)} for label, a in cases],
    }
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
        "about": f"US Gulf and Norway only from worldenergydata {SOURCE} (issue #921). Values unchanged, NOTES moved "
                 "to notes and replaced by note_id. Built by scripts/mcp/build_offshore_operator_production.py.",
        "worldenergydata_commit": COMMIT,
        "derived_from": SOURCE,
        "source_sha256": hashlib.sha256(raw).hexdigest(),
        "csv": "offshore_operator_production.csv",
        "csv_sha256": hashlib.sha256(cut.encode("utf-8")).hexdigest(),
        "rows": len(rows),
        "basis": "operated: full volumes by operator before equity division, without grouping by parent company",
        "access_date": sorted({r["ACCESS_DATE"] for r in rows}),
        "regions": TERMS,
        "notes": notes,
    }
    (DATA / "offshore_operator_production.json").write_text(json.dumps(sidecar, indent=2, ensure_ascii=False) + "\n",
                                                            encoding="utf-8")
    GOLDEN.write_text(json.dumps(golden, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
