"""Golden cases for oil_price_history (issue #922), never from the tool.

Reads the worldenergydata files data/wti-monthly.csv and
data/modules/oil_price/us_crude_oil_first_purchase_price.csv directly, filters the
rows and takes the simple mean, minimum and maximum with Python's csv and statistics
modules. Source fields come from mcp-server/data/oil_price_history.json. Refusal texts
are this server's wording of the refusals listed in issue #922.

    python3.12 scripts/mcp/build_oil_price_history_golden.py --worldenergydata ../worldenergydata
"""

from __future__ import annotations

import argparse
import csv
import json
import statistics
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "tests" / "js" / "fixtures" / "mcp-golden" / "oil_price_history.json"
SIDECAR = ROOT / "mcp-server" / "data" / "oil_price_history.json"
TERMS = "https://www.eia.gov/about/copyrights_reuse.php"

WTI_REFS = [
    "U.S. Energy Information Administration, Spot Prices for Crude Oil and Petroleum Products "
    "(Cushing, OK WTI, monthly), https://www.eia.gov/dnav/pet/PET_PRI_SPT_S1_M.htm",
    "datasets/oil-prices mirror, data/wti-monthly.csv, https://github.com/datasets/oil-prices",
]
FP_REFS = [
    "U.S. Energy Information Administration, bulk file PET.zip, series PET.F000000__3.A and "
    "PET.F000000__3.M (U.S. crude oil first purchase price), https://www.eia.gov/opendata/bulk/PET.zip",
]


def tables(wed: Path) -> dict[str, dict[str, dict[str, float]]]:
    wti: dict[str, float] = {}
    with open(wed / "data" / "wti-monthly.csv", newline="") as f:
        for row in csv.DictReader(f):
            wti[row["Date"][:7]] = float(row["Price"])
    fp: dict[str, dict[str, float]] = {"annual": {}, "monthly": {}}
    with open(wed / "data/modules/oil_price/us_crude_oil_first_purchase_price.csv", newline="") as f:
        for row in csv.DictReader(f):
            fp[row["frequency"]][row["period"]] = float(row["usd_per_bbl"])
    return {"wti_spot_monthly": {"monthly": wti}, "us_first_purchase": fp}


def outcome(t, sidecar, series, start, end, frequency="monthly"):
    table = t[series][frequency]
    rows = [{"date": p, "usd_per_bbl": v} for p, v in sorted(table.items()) if start <= p <= end]
    values = [r["usd_per_bbl"] for r in rows]
    lo = min(rows, key=lambda r: r["usd_per_bbl"])  # min() keeps the earliest on a tie
    hi = max(rows, key=lambda r: r["usd_per_bbl"])
    entry = sidecar["series"][series]
    last = entry["last_period"] if isinstance(entry["last_period"], str) else entry["last_period"][frequency]
    warnings = []
    if end == max(table):
        warnings.append(
            f"The range ends at the last period on file ({end}), retrieved {entry['retrieved']}. "
            "EIA may have published later periods or revised recent ones since then."
        )
    return {
        "result": {
            "series": series,
            "frequency": frequency,
            "unit": "USD per barrel, nominal",
            "start": start,
            "end": end,
            "prices": rows,
            "n_periods": len(rows),
            "mean_usd_per_bbl": statistics.fmean(values),
            "lowest": lo,
            "highest": hi,
            "source": {
                "publisher": entry["publisher"],
                "title": entry["title"],
                "url": entry["url"],
                "terms": TERMS,
                "licence": "US Government work, public domain",
                "retrieved": entry["retrieved"],
                "last_period": last,
                "csv_sha256": entry["csv_sha256"],
            },
        },
        "warnings": warnings,
        "references": WTI_REFS if series == "wti_spot_monthly" else FP_REFS,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--worldenergydata", type=Path, required=True)
    wed = parser.parse_args().worldenergydata
    commit = subprocess.run(["git", "-C", str(wed), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    t = tables(wed)
    sidecar = json.loads(SIDECAR.read_text())
    good = [
        ("WTI mean 2015-01 to 2020-12 (issue #922: 50.64 USD/bbl over 72 months; the tool example)",
         {"series": "wti_spot_monthly", "start": "2015-01", "end": "2020-12"}, ("wti_spot_monthly", "2015-01", "2020-12")),
        ("WTI March 2020 (issue #922: 29.21 USD/bbl)",
         {"series": "wti_spot_monthly", "start": "2020-03", "end": "2020-03"}, ("wti_spot_monthly", "2020-03", "2020-03")),
        ("WTI year 2020 given as YYYY", {"series": "wti_spot_monthly", "start": "2020", "end": "2020"},
         ("wti_spot_monthly", "2020-01", "2020-12")),
        ("WTI to the last month on file, with the snapshot warning",
         {"series": "wti_spot_monthly", "start": "2026-09", "end": "2026-11"}, ("wti_spot_monthly", "2026-09", "2026-11")),
        ("US first purchase 1859 to 1861, annual (issue #922: 1859 = 16.00 USD/bbl)",
         {"series": "us_first_purchase", "start": "1859", "end": "1861", "frequency": "annual"},
         ("us_first_purchase", "1859", "1861", "annual")),
        ("US first purchase monthly, first months 1974-01 to 1974-06",
         {"series": "us_first_purchase", "start": "1974-01", "end": "1974-06"}, ("us_first_purchase", "1974-01", "1974-06")),
    ]
    refused = [
        ("refused: monthly first purchase before 1974",
         {"series": "us_first_purchase", "start": "1973-12", "end": "1974-01"},
         "Input refused. start: 1973-12 is outside the file: us_first_purchase monthly covers 1974-01 to 2026-09 "
         "(monthly values begin in 1974-01; use frequency annual for earlier years)."),
        ("refused: end after the file",
         {"series": "wti_spot_monthly", "start": "2026-11", "end": "2027-01"},
         "Input refused. end: 2027-01 is outside the file: wti_spot_monthly monthly covers 1986-01 to 2026-11. Correct the inputs named above and call again."),
        ("refused: end before start",
         {"series": "wti_spot_monthly", "start": "2020-03", "end": "2020-01"},
         "Input refused. end: 2020-01 is before start 2020-03. Give an end at or after the start."),
        ("refused: annual WTI",
         {"series": "wti_spot_monthly", "start": "2020", "end": "2020", "frequency": "annual"},
         "Input refused. frequency: wti_spot_monthly is held as monthly values only. EIA's annual WTI average is a "
         "mean of daily closes, not of months, so it is not derived here. Use frequency monthly."),
        ("refused: unknown series", {"series": "brent_spot", "start": "2020", "end": "2020"},
         'Input refused. series: must be one of "wti_spot_monthly", "us_first_purchase", received "brent_spot". Use one of these values.'),
    ]
    cases = [{"label": label, "arguments": args, "outcome": outcome(t, sidecar, *spec)} for label, args, spec in good]
    cases += [{"label": label, "arguments": args, "refused": text} for label, args, text in refused]
    doc = {
        "tool": "oil_price_history",
        "review_basis": "Expected values are not the tool's: scripts/mcp/build_oil_price_history_golden.py reads the "
        f"worldenergydata files data/wti-monthly.csv and data/modules/oil_price/us_crude_oil_first_purchase_price.csv at {commit[:12]} "
        "with Python's csv module and takes the mean with statistics.fmean. The issue #922 golden values hold: WTI 2020-03 = 29.21, "
        "WTI mean 2015-01 to 2020-12 = 50.644 over 72 months, first purchase 1859 = 16.00 USD/bbl. "
        "Refusal texts are this server's wording of the refusals listed in issue #922.",
        "cases": cases,
    }
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(cases)} cases")


if __name__ == "__main__":
    main()
