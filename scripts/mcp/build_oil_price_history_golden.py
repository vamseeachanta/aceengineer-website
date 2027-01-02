"""Generate first purchase cases independently from the pinned worldenergydata CSV.

    python3.12 scripts/mcp/build_oil_price_history_golden.py --worldenergydata ../worldenergydata

The only input is the path of a Git checkout containing the recorded commit.
The cases below use inclusive year or month bounds and the file's two frequencies.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import statistics
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "tests" / "js" / "fixtures" / "mcp-golden" / "oil_price_history.json"
SIDECAR = ROOT / "mcp-server" / "data" / "oil_price_history.json"
CSV = "data/modules/oil_price/us_crude_oil_first_purchase_price.csv"
TERMS = "https://www.eia.gov/about/copyrights_reuse.php"
SERIES = "us_first_purchase"
REFERENCES = [
    "U.S. Energy Information Administration, bulk file PET.zip, series PET.F000000__3.A and "
    "PET.F000000__3.M (U.S. crude oil first purchase price), https://www.eia.gov/opendata/bulk/PET.zip",
]

# Input arguments and expected bounds are separate so YYYY expansion is tested.
GOOD = [
    ("First six months, including a tie for the lowest price",
     {"start": "1974-01", "end": "1974-06"}, "1974-01", "1974-06"),
    ("First purchase 1859 to 1861, annual (issue #922)",
     {"start": "1859", "end": "1861", "frequency": "annual"}, "1859", "1861"),
    ("One month", {"start": "2020-03", "end": "2020-03"}, "2020-03", "2020-03"),
    ("Whole year given as YYYY", {"start": "2020", "end": "2020"}, "2020-01", "2020-12"),
    ("Last quarter on file, with the snapshot warning",
     {"start": "2026-07", "end": "2026-09"}, "2026-07", "2026-09"),
]
REFUSED = [
    ("monthly before 1974", {"start": "1973-12", "end": "1974-01"},
     "Input refused. start: 1973-12 is outside the file: us_first_purchase monthly covers 1974-01 to 2026-09 "
     "(monthly values begin in 1974-01; use frequency annual for earlier years)."),
    ("end after the file", {"start": "2026-09", "end": "2026-10"},
     "Input refused. end: 2026-10 is outside the file: us_first_purchase monthly covers 1974-01 to 2026-09. "
     "Correct the inputs named above and call again."),
    ("end before start", {"start": "2020-03", "end": "2020-02"},
     "Input refused. end: 2020-02 is before start 2020-03. us_first_purchase monthly covers 1974-01 to 2026-09. "
     "Give an end at or after the start."),
    ("WTI withheld", {"series": "wti_spot_monthly", "start": "2020-03", "end": "2020-03"},
     'Input refused. series: must be one of "us_first_purchase", received "wti_spot_monthly". Use one of these values.'),
    ("unknown series", {"series": "brent_spot", "start": "2020", "end": "2020"},
     'Input refused. series: must be one of "us_first_purchase", received "brent_spot". Use one of these values.'),
]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--worldenergydata", type=Path, required=True)
    wed = parser.parse_args().worldenergydata
    sidecar = json.loads(SIDECAR.read_text())
    commit = sidecar["derived_from_commit"]
    entry = sidecar["series"][SERIES]
    raw = subprocess.check_output(["git", "-C", wed, "show", f"{commit}:{CSV}"])
    if hashlib.sha256(raw).hexdigest() != entry["csv_sha256"]:
        raise ValueError("worldenergydata first purchase file differs from the pinned snapshot")
    reader = csv.DictReader(raw.decode("utf-8").splitlines())
    if reader.fieldnames != ["frequency", "period", "usd_per_bbl"]:
        raise ValueError("unexpected first purchase header")
    records = list(reader)

    cases = []
    for label, args, start, end in GOOD:
        frequency = args.get("frequency", "monthly")
        rows = [
            {"date": row["period"], "usd_per_bbl": float(row["usd_per_bbl"])}
            for row in records if row["frequency"] == frequency and start <= row["period"] <= end
        ]
        last = entry["last_period"][frequency]
        warnings = []
        if end == last:
            warnings.append(
                f"The range ends at the last period on file ({end}), retrieved {entry['retrieved']}. "
                "EIA may have published later periods or revised recent ones since then."
            )
        result = {
            "series": SERIES,
            "frequency": frequency,
            "unit": "USD per barrel, nominal",
            "start": start,
            "end": end,
            "prices": rows,
            "n_periods": len(rows),
            "mean_usd_per_bbl": statistics.fmean(r["usd_per_bbl"] for r in rows),
            "lowest": min(rows, key=lambda r: r["usd_per_bbl"]),
            "highest": max(rows, key=lambda r: r["usd_per_bbl"]),
            "source": {
                "publisher": entry["publisher"],
                "title": entry["title"],
                "url": entry["url"],
                "terms": TERMS,
                "licence": entry["licence"],
                "retrieved": entry["retrieved"],
                "last_period": last,
                "csv_sha256": entry["csv_sha256"],
            },
        }
        cases.append({
            "label": label,
            "arguments": {"series": SERIES, **args},
            "outcome": {"result": result, "warnings": warnings, "references": REFERENCES},
        })
    cases.extend({"label": f"refused: {label}", "arguments": {"series": SERIES, **args}, "refused": text}
                 for label, args, text in REFUSED)
    doc = {
        "tool": "oil_price_history",
        "review_basis": f"scripts/mcp/build_oil_price_history_golden.py reads worldenergydata {CSV} at {commit[:12]} "
        "with Python csv and computes means with statistics.fmean. The 1859 row is 16.00 USD/bbl (issue #922).",
        "cases": cases,
    }
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False, allow_nan=False) + "\n")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(cases)} cases")


if __name__ == "__main__":
    main()
