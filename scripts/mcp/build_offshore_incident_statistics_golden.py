"""Golden cases for offshore_incident_statistics (issue #916), never from the tool.

Reads the worldenergydata tables data/modules/hse/incident_statistics/annual_counts.csv
and data/modules/hse/uk_offshore/annual_counts.csv directly with Python's csv module,
filters the rows and sums the published counts. Source fields come from
mcp-server/data/offshore_incident_statistics.json. Warning and refusal texts are this
server's wording of the limits and refusals listed in issue #916.

    python3.12 scripts/mcp/build_offshore_incident_statistics_golden.py --worldenergydata ../worldenergydata
"""

from __future__ import annotations

import argparse
import csv
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "tests" / "js" / "fixtures" / "mcp-golden" / "offshore_incident_statistics.json"
SIDECAR = ROOT / "mcp-server" / "data" / "offshore_incident_statistics.json"
PEOPLE = {"fatalities", "injuries"}
# BSEE footnote 1 on the Spills row of every year block of the listing; the table leaves note empty for spills.
SPILL_NOTE = "The numbers in the Spills column include spills of oil, drilling mud, and other chemicals."
PERIOD_NAMES = [("fiscal_year", "BSEE fiscal years (October to September, to FY2017)"),
                ("fourth_quarter", "the October to December 2017 quarter"),
                ("calendar_year", "calendar years (from 2018)")]


def us_rows(wed: Path) -> list[dict]:
    rows = []
    with open(wed / "data/modules/hse/incident_statistics/annual_counts.csv", newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            rows.append({
                "year": int(r["year"]),
                "category": r["category"],
                "published_count": int(r["published_count"]),
                "workbook_recount": int(r["recounted_count"]) if r["recounted_count"] else None,
                "unit": "people" if r["category"] in PEOPLE else "incidents",
                "period_type": r["period_type"],
                "period_start": r["period_start"],
                "period_end": r["period_end"],
                "note": (" ".join(x for x in (r["note"], SPILL_NOTE) if x) if r["category"] == "spills_1_bbl_or_more"
                         else r["note"] or None),
                "source_url": r["source_url"],
                "workbook_url": r["workbook_url"] or None,
            })
    return rows


def uk_rows(wed: Path) -> list[dict]:
    rows = []
    with open(wed / "data/modules/hse/uk_offshore/annual_counts.csv", newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            rows.append({
                "year": int(r["year"]),
                "category": f"{r['series']}_{r['category']}",
                "published_count": int(r["count"]),
                "unit": "people" if r["series"] == "injuries" else "incidents",
                "period_type": "calendar_year",
                "period_start": f"{r['year']}-01-01",
                "period_end": f"{r['year']}-12-31",
                "provisional": r["provisional"] == "true",
                "locator": f"figure {r['figure']}, report page {r['page']} (PDF page {r['pdf_page']})",
                "source_url": r["source_url"],
            })
    return rows


def outcome(tables, sidecar, region, category, start, end):
    rows = sorted((r for r in tables[region] if r["category"] == category and start <= r["year"] <= end),
                  key=lambda r: r["period_start"])
    entry = sidecar[region]
    warnings = []
    if region == "us_ocs":
        types = {r["period_type"] for r in rows}
        if len(types) > 1:
            named = [name for t, name in PERIOD_NAMES if t in types]
            warnings.append(
                f"The range mixes {', '.join(named[:-1])} and {named[-1]}. "
                "Read each row with its period dates; do not treat the rows as equal years.")
        differ = [r for r in rows if r["workbook_recount"] is not None and r["workbook_recount"] != r["published_count"]]
        if differ:
            warnings.append(
                f"For {', '.join(f'{r['period_type']} {r['year']}' for r in differ)} the recount of BSEE's own incident workbook "
                "differs from the count BSEE publishes. published_count is the published figure; workbook_recount is shown for reference.")
        source = {k: entry[k] for k in ("publisher", "title", "url", "terms", "retrieved", "csv_sha256")}
        refs = [f"{entry['publisher']}, {entry['title']}, {entry['url']} (retrieved {entry['retrieved']})",
                "Table: worldenergydata data/modules/hse/incident_statistics/annual_counts.csv, built by worldenergydata.hse.incident_statistics"]
    else:
        provisional = [str(r["year"]) for r in rows if r["provisional"]]
        if provisional:
            warnings.append(f"HSE marks {', '.join(provisional)} as provisional; later reports may revise it.")
        source = {k: entry[k] for k in ("publisher", "title", "url", "licence", "terms", "retrieved", "csv_sha256")}
        source = {**{k: source[k] for k in ("publisher", "title", "url", "licence", "terms")}, "required_attribution": entry["attribution"],
                  "retrieved": entry["retrieved"], "csv_sha256": entry["csv_sha256"]}
        refs = [f"{entry['publisher']}, {entry['title']}, {entry['url']} (retrieved {entry['retrieved']}). {entry['attribution']}",
                "Table: worldenergydata data/modules/hse/uk_offshore/annual_counts.csv, built by scripts/hse/build_uk_offshore_statistics.py "
                "from the count rows below report figures 8 to 10"]
    if len(rows) > 1:
        warnings.append("Reporting rules and coverage change over time, so a change between years is not by itself a change in safety "
                        "performance. These are counts, not rates: no work-hours are on file.")
    return {
        "result": {
            "region": region, "category": category, "unit": rows[0]["unit"], "start_year": start, "end_year": end,
            "periods": rows, "n_periods": len(rows), "total_count": sum(r["published_count"] for r in rows), "source": source,
        },
        "warnings": warnings,
        "references": refs,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--worldenergydata", type=Path, required=True)
    parser.add_argument("--commit", help="worldenergydata commit of the tables, when --worldenergydata is not a checkout "
                        "(for example a folder holding the pinned copies, whose sha256 the sidecar records)")
    opts = parser.parse_args()
    wed = opts.worldenergydata
    commit = opts.commit or subprocess.run(["git", "-C", str(wed), "rev-parse", "HEAD"], capture_output=True, text=True,
                                           check=True).stdout.strip()
    tables = {"us_ocs": us_rows(wed), "uk": uk_rows(wed)}
    sidecar = json.loads(SIDECAR.read_text())
    good = [
        ("US lifting 2018 to 2024 (issue #916: CY2018 = 111, CY2024 = 388; the tool example)", ("us_ocs", "lifting", 2018, 2024)),
        ("US lifting FY2007 (issue #916: 153)", ("us_ocs", "lifting", 2007, 2007)),
        ("US fatalities 2007 to 2009 (issue #916: FY2008 = 10, helicopter note)", ("us_ocs", "fatalities", 2007, 2009)),
        ("US fatalities 2016 to 2018, across the fiscal-to-calendar change", ("us_ocs", "fatalities", 2016, 2018)),
        ("US lifting 2017 alone: FY2017 and the October to December 2017 quarter, 97 + 26 = 123", ("us_ocs", "lifting", 2017, 2017)),
        ("US spills 2024 with BSEE footnote 1 (13)", ("us_ocs", "spills_1_bbl_or_more", 2024, 2024)),
        ("US fatalities 2019, six counts of which BSEE assigns two to itself", ("us_ocs", "fatalities", 2019, 2019)),
        ("US injuries 2024 to 2025 (issue #916: 223 and 192)", ("us_ocs", "injuries", 2024, 2025)),
        ("UK hydrocarbon releases 2016 (issue #916: 61)", ("uk", "dangerous_occurrences_hydrocarbon_releases", 2016, 2016)),
        ("UK fatal injuries 2016 to 2025, with the provisional year", ("uk", "injuries_fatal", 2016, 2025)),
    ]
    refused = [
        ("refused: a UK category for the US",
         {"region": "us_ocs", "category": "injuries_fatal", "start_year": 2018, "end_year": 2020},
         "Input refused. category: injuries_fatal is not a us_ocs category. us_ocs takes fatalities, injuries, collisions, "
         "explosions, fires, gas_releases, lifting, loss_of_well_control, musters, spills_1_bbl_or_more. Correct the inputs named above and call again."),
        ("refused: a year before the table",
         {"region": "uk", "category": "releases_major", "start_year": 2015, "end_year": 2016},
         "Input refused. start_year: 2015 is outside the table: uk releases_major covers 2016 to 2025. Received: start_year 2015. Correct the inputs named above and call again."),
        ("refused: end before start",
         {"region": "us_ocs", "category": "fires", "start_year": 2020, "end_year": 2019},
         "Input refused. end_year: 2019 is before start_year 2020. Give an end at or after the start. "
         "Received: start_year 2020; end_year 2019."),
    ]
    cases = [{"label": label, "arguments": {"region": s[0], "category": s[1], "start_year": s[2], "end_year": s[3]},
              "outcome": outcome(tables, sidecar, *s)} for label, s in good]
    cases += [{"label": label, "arguments": args, "refused": text} for label, args, text in refused]
    doc = {
        "tool": "offshore_incident_statistics",
        "review_basis": "Expected values are not the tool's: scripts/mcp/build_offshore_incident_statistics_golden.py reads the "
        "worldenergydata tables data/modules/hse/incident_statistics/annual_counts.csv and data/modules/hse/uk_offshore/annual_counts.csv "
        f"at {commit[:12]} with Python's csv module. The issue #916 golden rows hold: US lifting FY2007 = 153, CY2018 = 111, "
        "CY2024 = 388; fatalities FY2008 = 10, CY2024 = 1; injuries CY2024 = 223, CY2025 = 192; UK hydrocarbon releases 2016 = 61. "
        "Warning and refusal texts are this server's wording of the limits and refusals listed in issue #916.",
        "cases": cases,
    }
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(cases)} cases")


if __name__ == "__main__":
    main()
